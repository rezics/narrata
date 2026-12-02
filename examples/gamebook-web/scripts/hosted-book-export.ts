import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { encodeChoiceGraphUpload } from "../../../services/choice-graph/src/upload.ts";
import { hostedBookChapterCount } from "../src/hosted-book/catalogue.ts";
import { createHostedBookAuthoring, hostedBookId } from "./hosted-book-source.ts";
import { exportCheckedAuthorSource, publishedChoiceLabels } from "./hosted-book-author-source.ts";

const count = hostedBookChapterCount(process.env.NARRATA_HOSTED_BOOK_CHAPTERS);
let step = 0;
// Only this public fixture uses fixed entropy. A repeated export pins the same checked release.
const author = await createHostedBookAuthoring(count, {
  now: () => 1_800_000_000_000,
  random: bytes => {
    if (bytes.length > 32) throw new Error("Unexpected fixture entropy length");
    bytes.set(createHash("sha256").update("harbor-lights:" + count + ":" + step++).digest().subarray(0, bytes.length));
  },
});
try {
  const initial = author.current();
  const draft = author.insertSelector({ expectedRevision: initial.revision, afterBlockId: "quay-remainder" });
  const edition = await author.publish({ expectedRevision: draft.revision });
  const directory = new URL("../../../.temp/harbor-lights-" + count + "/", import.meta.url);
  const upload = "publication.json";
  const { publication, documents, labels, optionLabelKeys } = edition;
  const { artifactId, publicationId } = publication;
  const workId = hostedBookId;
  const checkedSource = author.checkedSource();
  const choicesByNode = publishedChoiceLabels(checkedSource, optionLabelKeys);
  if (process.env.NARRATA_HOSTED_BOOK_EXPORT_AUTHOR === "1") {
    const authorDirectory = new URL("../../../.temp/harbor-lights-author-" + count + "/", import.meta.url);
    const source = await exportCheckedAuthorSource(checkedSource, initial.publication);
    await mkdir(authorDirectory, { recursive: true });
    await writeFile(new URL("source.json", authorDirectory), source);
  }
  await mkdir(directory, { recursive: true });
  await Promise.all([
    writeFile(new URL(upload, directory), encodeChoiceGraphUpload(publication, [initial.publication])),
    writeFile(new URL("releases.json", directory), JSON.stringify([{ workId, publicationId, upload }]) + "\n"),
    writeFile(new URL("host.json", directory), JSON.stringify({
      workId, publicationId, artifactId, toc: author.toc, documents, labels, optionLabelKeys: Object.fromEntries(optionLabelKeys), choicesByNode,
    }) + "\n"),
  ]);
  console.log(fileURLToPath(directory));
  console.log(publicationId);
} finally { author.close(); }
