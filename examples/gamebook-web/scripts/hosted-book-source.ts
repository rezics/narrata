import { decodeRecord, loadAuthoring } from "@rezics/narrata/server";
import type { Authoring, ContentOutline, Diagnostic, DraftRecord, Entropy, GraphSource, PackageSource, ProjectManifest, Publication } from "@rezics/narrata/server";
import { hostedBookChapterIds, hostedBookProvider, maxHostedBookChapters } from "../src/hosted-book/catalogue.ts";
import {
  chapterContentOutline, insertChoiceMarker, parseChapterDocument, toNativeChapter,
  type ChapterDocument,
} from "../src/hosted-book/document.ts";
import { branch, earnTrust, harborScenes, ref } from "./hosted-book-scenes.ts";
import { generateHarborSurvey, surveyAnchors, type HarborSurvey } from "./hosted-book-survey.ts";

export const hostedBookId = "harbor-lights";
export const hostedBookLanguages = ["en", "zh-Hans"] as const;
export type HostedBookLanguage = (typeof hostedBookLanguages)[number];
type BaseChapter = (typeof hostedBookChapterIds)[number];
type LocalizedText = Readonly<Record<HostedBookLanguage, string>>;
type ChapterDocuments = Readonly<Record<BaseChapter, ChapterDocument> & Record<string, ChapterDocument>>;
type Labels = Readonly<Record<HostedBookLanguage, Readonly<Record<string, string>>>>;
export type HostedBookDocuments = Readonly<Record<HostedBookLanguage, ChapterDocuments>>;
export type HostedBookTocEntry =
  | { readonly kind: "section"; readonly id: string; readonly title: LocalizedText; readonly children: readonly HostedBookTocEntry[] }
  | { readonly kind: "chapter"; readonly id: string; readonly title: LocalizedText };

const hostedBookLabels: Labels = {
  en: {
    title: "Harbor Lights",
    "chapter.quay": "The quay", "chapter.hold": "The cargo hold",
    "option.visit": "Visit the cargo hold", "option.stay": "Stay on the quay",
    "option.help": "Help sort the cargo", "option.return": "Return to the quay",
    "option.pack": "Tie down the last crate", "option.leave-hold": "Leave the cargo as it is",
    "option.vouch": "Ask the keeper to vouch for you", "option.leave": "Take the public ferry",
    "ending.dock": "A place aboard", "ending.ferry": "The evening ferry",
    ...sceneLabels("en"),
  },
  "zh-Hans": {
    title: "港灯",
    "chapter.quay": "码头", "chapter.hold": "货舱",
    "option.visit": "去货舱看看", "option.stay": "留在码头",
    "option.help": "帮忙整理货物", "option.return": "回码头",
    "option.pack": "把最后一个木箱绑牢", "option.leave-hold": "让货物保持原样",
    "option.vouch": "请看守为你作保", "option.leave": "坐公共渡船",
    "ending.dock": "船上有了一个位置", "ending.ferry": "晚班渡船",
    ...sceneLabels("zh-Hans"),
  },
};

const hostedBookToc: readonly HostedBookTocEntry[] = [
  {
    kind: "section", id: "harbor", title: { en: "At the harbor", "zh-Hans": "港口" }, children: [
      { kind: "chapter", id: "quay", title: { en: "The quay", "zh-Hans": "码头" } },
      { kind: "chapter", id: "hold", title: { en: "The cargo hold", "zh-Hans": "货舱" } },
      { kind: "section", id: "harbor-stops", title: { en: "Around the harbor", "zh-Hans": "港区各处" },
        children: harborScenes.map(({ id, text }) => ({ kind: "chapter", id, title: text.title })) },
    ],
  },
];

const quayOpening = "quay-opening";
const quayVisit = "quay-visit";
const quayRemainder = "quay-remainder";
const quayFinish = "quay-finish";
const holdOpening = "hold-opening";
const holdChoice = "hold-choice";
const holdResumed = "hold-resumed";
const holdReturn = "hold-return";
const holdClosing = "hold-closing";

const bodyText: Readonly<Record<HostedBookLanguage, {
  opening: string; remainder: string; hold: string; holdResumed: string; holdClosing: string; marker: string;
}>> = {
  en: {
    opening: "A lamp still burned over the quay. The keeper tilted his head toward the cargo hold.",
    remainder: "At the far end of the quay, the evening ferry sounded its horn.",
    hold: "The keeper was sorting crates in the cargo hold. He set aside a wet ledger and made room beside him.",
    holdResumed: "Back in the hold, the keeper handed you the rope for the last crate.",
    holdClosing: "The keeper shut the ledger. You climbed back out to the quay.",
    marker: "A choice is available in the interactive edition.",
  },
  "zh-Hans": {
    opening: "码头上还亮着一盏灯。看守朝货舱抬了抬下巴。",
    remainder: "码头尽头，晚班渡船鸣了一声笛。",
    hold: "看守正在货舱里整理木箱。他把湿漉漉的账本搁到一边，在身旁让出一个位置。",
    holdResumed: "回到货舱，看守把绑最后一个木箱的绳子递给你。",
    holdClosing: "看守合上账本。你爬出货舱，回到码头。",
    marker: "这里有一个互动选项。",
  },
};

function sceneLabels(language: HostedBookLanguage) {
  return Object.fromEntries(harborScenes.flatMap(({ id, text, enter }) => [
    [`chapter.${id}`, text.title[language]], [`option.${enter.key}`, text.enter[language]],
    [`option.${id}-help`, text.help[language]], [`option.${id}-leave`, text.leave[language]],
  ]));
}

function call(graph: string, continuation: string): GraphSource["nodes"][string] {
  return { type_id: "narrata.call", data: { target: { kind: "local", graph }, on_return: { back: continuation } } };
}

const remainderPassage = { title: ref("chapter.quay"), body: { unit: ref("quay"), first: quayRemainder } };

function bookSource(survey: HarborSurvey | undefined) {
  const quayStops = harborScenes.filter(scene => scene.id !== "signal");
  const surveyOptions = survey ? [branch("enter-survey", "call-survey")] : [];
  const surveyCalls: GraphSource["nodes"] = survey ? { "call-survey": call("survey", "remainder") } : {};
  const manifest: ProjectManifest = {
    format_version: 2, packages: { harbor: "harbor.json" }, product: {
      id: hostedBookId, title: ref("title"), entry: { package: "harbor", graph: "journey" }, shared: { trust: false },
      endings: { dock: { title: ref("ending.dock") }, ferry: { title: ref("ending.ferry") } },
    },
  };
  const pkg: PackageSource = {
    id: "example.harbor-lights", version: "1.0.0", exports: ["journey"], graphs: {
      journey: {
        entry: "quay", shared: { trust: "bool" }, outcomes: ["dock", "ferry"], nodes: {
          quay: { type_id: "narrata.passage", data: {
            title: ref("chapter.quay"), body: { unit: ref("quay"), first: quayOpening, last: quayVisit },
            choice_points: [{ key: "route", placement: quayVisit, options: [
              branch("visit", "visit"), ...quayStops.map(scene => scene.enter), ...surveyOptions, branch("stay", "remainder"),
            ] }],
          } },
          visit: call("hold", "remainder"),
          ...Object.fromEntries(quayStops.map(scene => [`call-${scene.id}`, call(scene.id, "remainder")])),
          ...surveyCalls,
          remainder: { type_id: "narrata.passage", data: { ...remainderPassage, next: "ferry" } },
          dock: { type_id: "narrata.return", data: { outcome: "dock" } },
          ferry: { type_id: "narrata.return", data: { outcome: "ferry" } },
        },
      },
      hold: {
        entry: "cargo", shared: { trust: "bool" }, outcomes: ["back"], nodes: {
          cargo: { type_id: "narrata.passage", data: {
            title: ref("chapter.hold"), body: { unit: ref("hold"), first: holdOpening, last: holdChoice },
            choice_points: [{ key: "sorting", placement: holdChoice, options: [
              earnTrust(branch("help", "closing")),
              branch("enter-signal", "signal"),
              branch("return", "closing"),
            ] }],
          } },
          signal: call("signal", "resumed"),
          resumed: { type_id: "narrata.passage", data: {
            title: ref("chapter.hold"), body: { unit: ref("hold"), first: holdResumed, last: holdReturn },
            choice_points: [{ key: "packing", placement: holdReturn, options: [
              earnTrust(branch("pack", "closing")), branch("leave-hold", "closing"),
            ] }],
          } },
          closing: { type_id: "narrata.passage", data: { body: { unit: ref("hold"), first: holdClosing }, next: "back" } },
          back: { type_id: "narrata.return", data: { outcome: "back" } },
        },
      },
      ...Object.fromEntries(harborScenes.map(scene => [scene.id, scene.graph])),
      ...survey?.graphs,
    },
  };
  return { manifest, packages: [["harbor", pkg]] as const };
}

type ChoiceRecord = Extract<DraftRecord, { kind: "choice_point" }>;

function chapter(content: unknown[]): ChapterDocument {
  return parseChapterDocument({ version: "rezics-document-v1", profile: "blocks", doc: { type: "doc", content } });
}

function initialDocuments(records: readonly DraftRecord[], survey: HarborSurvey | undefined): HostedBookDocuments {
  const choices = new Map<string, ChoiceRecord>();
  for (const record of records) if (record.kind === "choice_point") choices.set(record.payload.key, record);
  function choiceId(key: string): string {
    const id = choices.get(key)?.payload.id;
    if (!id) throw new Error(`Reference story choice ${key} has no minted identity`);
    return id;
  }
  const route = choiceId("route");
  const sorting = choiceId("sorting");
  const packing = choiceId("packing");
  const paragraph = (id: string, prose: string) => ({ type: "paragraph", attrs: { id }, content: [{ type: "text", text: prose }] });
  function locale(language: HostedBookLanguage) {
    const copy = bodyText[language];
    const quay = insertChoiceMarker(chapter([paragraph(quayOpening, copy.opening), paragraph(quayRemainder, copy.remainder)]), {
      blockId: quayVisit, choicePointId: route, fallback: copy.marker, beforeBlockId: quayRemainder,
    });
    let hold = chapter([
      paragraph(holdOpening, copy.hold), paragraph(holdResumed, copy.holdResumed), paragraph(holdClosing, copy.holdClosing),
    ]);
    hold = insertChoiceMarker(hold, { blockId: holdChoice, choicePointId: sorting, fallback: copy.marker, beforeBlockId: holdResumed });
    hold = insertChoiceMarker(hold, { blockId: holdReturn, choicePointId: packing, fallback: copy.marker, beforeBlockId: holdClosing });
    const documents: Partial<Record<BaseChapter, ChapterDocument>> = { quay, hold };
    for (const scene of harborScenes) {
      documents[scene.id] = insertChoiceMarker(chapter([
        paragraph(scene.opening, scene.text.opening[language]), paragraph(scene.closing, scene.text.closing[language]),
      ]), { blockId: scene.marker, choicePointId: choiceId(scene.point), fallback: copy.marker, beforeBlockId: scene.closing });
    }
    const { pilot, tide, workshop, records: archive, signal } = documents;
    if (!pilot || !tide || !workshop || !archive || !signal) throw new Error("A chapter has no document");
    const checkpoints = Object.fromEntries((survey?.chapters ?? []).map(scene => {
      const anchors = surveyAnchors(scene.id);
      const document = insertChoiceMarker(chapter([
        paragraph(anchors.opening, scene.opening[language]), paragraph(anchors.closing, scene.closing[language]),
      ]), { blockId: anchors.marker, choicePointId: choiceId(scene.id), fallback: copy.marker, beforeBlockId: anchors.closing });
      return [scene.id, document];
    }));
    return { ...checkpoints, quay, hold, pilot, tide, workshop, records: archive, signal };
  }
  return { en: locale("en"), "zh-Hans": locale("zh-Hans") };
}

export interface HostedBookDraft {
  readonly revision: number;
  readonly documents: HostedBookDocuments;
}

export interface HostedBookEdition extends HostedBookDraft {
  readonly publication: Publication;
  readonly diagnostics: readonly Diagnostic[];
  readonly optionLabelKeys: ReadonlyMap<string, string>;
  readonly labels: Labels;
}

export interface HostedBookCheckedSource {
  readonly revision: number;
  readonly publicationId: string;
  readonly artifactId: string;
  readonly records: readonly DraftRecord[];
  readonly outline: ContentOutline;
}

export interface HostedBookAuthoring {
  readonly toc: readonly HostedBookTocEntry[];
  draft(): HostedBookDraft;
  current(): HostedBookEdition;
  checkedSource(): HostedBookCheckedSource;
  edition(artifactId: string): HostedBookEdition | undefined;
  insertSelector(input: unknown): HostedBookDraft;
  publish(input: unknown, beforeSwitch?: (edition: HostedBookEdition) => Promise<void>): Promise<HostedBookEdition>;
  close(): void;
}

export class HostedBookAuthoringError extends Error {
  constructor(readonly status: 400 | 409 | 422, message: string, readonly diagnostics: readonly Diagnostic[] = []) {
    super(message);
    this.name = "HostedBookAuthoringError";
  }
}

export function hostedBookChapterRevision(revision: number, language: HostedBookLanguage, chapterId: string): string {
  return `${hostedBookId}:${revision}:${language}:${chapterId}`;
}

function outlineFor(draft: HostedBookDraft, language: HostedBookLanguage) {
  const units = Object.entries(draft.documents[language]).map(([chapterId, document]) => {
    const revision = hostedBookChapterRevision(draft.revision, language, chapterId);
    return [chapterId, toNativeChapter({ revision, document }, revision)] as const;
  });
  return chapterContentOutline(hostedBookProvider, Object.fromEntries(units));
}

function compile(api: Authoring, records: readonly DraftRecord[], draft: HostedBookDraft, labels: Labels, previous?: Publication) {
  const english = outlineFor(draft, "en");
  if (JSON.stringify(english) !== JSON.stringify(outlineFor(draft, "zh-Hans"))) {
    throw new HostedBookAuthoringError(422, "Translations must share the same choice and paragraph anchors");
  }
  const drafts = api.createDrafts();
  try {
    for (const record of records) drafts.add(record);
    drafts.addOutline(english);
    const result = drafts.publish(previous ? { previous } : {});
    const publication = result.publication;
    if (!publication || result.report.status !== "switchable") {
      publication?.free();
      throw new HostedBookAuthoringError(422, "The book draft did not pass publication checks", result.report.diagnostics);
    }
    try {
      const checked = result.records.map(record => decodeRecord(record.bytes));
      const optionLabelKeys = new Map<string, string>();
      for (const record of checked) {
        if (record.kind !== "choice_point") continue;
        for (const option of record.payload.options) {
          if (option.id && option.label?.provider === hostedBookProvider) optionLabelKeys.set(option.id, option.label.key);
        }
      }
      const edition: HostedBookEdition = { ...draft, publication, diagnostics: result.report.diagnostics, optionLabelKeys, labels };
      return { edition, records: checked, outline: english };
    } catch (error) {
      publication.free();
      throw error;
    }
  } finally { drafts.free(); }
}

function request(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new HostedBookAuthoringError(400, "Invalid authoring request");
  return Object.fromEntries(Object.entries(input));
}

function checkedRevision(value: unknown, actual: number): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new HostedBookAuthoringError(400, "Invalid draft revision");
  if (value !== actual) throw new HostedBookAuthoringError(409, "The draft changed. Reload before editing or publishing.");
}

function checkedRecord(api: Authoring, record: DraftRecord): DraftRecord {
  const result = api.validateRecord(record);
  if (!result.record || !result.complete) throw new HostedBookAuthoringError(422, "Invalid chapter-end choice", result.diagnostics);
  return decodeRecord(result.record.bytes);
}

/** The reference host supplies access control, transport and graph registration around this flow. */
export async function createHostedBookAuthoring(
  chapters: number = hostedBookChapterIds.length, entropy?: Entropy,
): Promise<HostedBookAuthoring> {
  if (!Number.isSafeInteger(chapters) || chapters < hostedBookChapterIds.length || chapters > maxHostedBookChapters) {
    throw new RangeError("Invalid hosted book chapter count");
  }
  const survey = generateHarborSurvey(chapters - hostedBookChapterIds.length);
  const labels = survey ? {
    en: { ...hostedBookLabels.en, ...survey.labels.en },
    "zh-Hans": { ...hostedBookLabels["zh-Hans"], ...survey.labels["zh-Hans"] },
  } : hostedBookLabels;
  const api = await loadAuthoring();
  const source = bookSource(survey);
  const minter = api.createMinter(entropy);
  const initial = (() => {
    try {
      const filled = minter.fill(source.manifest, source.packages);
      if (!filled.complete) throw new HostedBookAuthoringError(422, "Could not allocate reference story identities", filled.diagnostics);
      const records = filled.records.map(record => decodeRecord(record.bytes));
      return compile(api, records, { revision: 1, documents: initialDocuments(records, survey) }, labels);
    } catch (error) { minter.free(); throw error; }
  })();
  let current = initial;
  let records = initial.records;
  let draft: HostedBookDraft = { revision: current.edition.revision, documents: current.edition.documents };
  const editions = new Map([[current.edition.publication.artifactId, current.edition]]);
  let closed = false;

  function checkOpen() { if (closed) throw new Error("Hosted book authoring has closed"); }

  return {
    toc: survey ? [...hostedBookToc, survey.toc] : hostedBookToc,
    draft: () => structuredClone(draft),
    current: () => current.edition,
    checkedSource() {
      checkOpen();
      const { revision, publication } = current.edition;
      return structuredClone({
        revision, publicationId: publication.publicationId, artifactId: publication.artifactId,
        records: current.records, outline: current.outline,
      });
    },
    edition: artifactId => editions.get(artifactId),
    insertSelector(input) {
      checkOpen();
      const edit = request(input);
      checkedRevision(edit.expectedRevision, draft.revision);
      if (edit.afterBlockId !== quayRemainder) throw new HostedBookAuthoringError(400, "This selector belongs after the last paragraph of The quay");
      const remainder = records.find(record => record.kind === "node" && record.key === "remainder");
      if (remainder?.kind !== "node" || !remainder.payload.id) throw new Error("The reference story is missing its chapter-end passage");
      if (remainder.choice_order?.length) throw new HostedBookAuthoringError(409, "This chapter already has its final choice");
      const minted = minter.mint({ choicePoints: 1, options: 2 });
      const [pointId] = minted.choice_points;
      const [vouchId, leaveId] = minted.options;
      if (!pointId || !vouchId || !leaveId) throw new Error("The authoring SDK omitted a requested chapter-end identity");
      const finish = checkedRecord(api, {
        format_version: remainder.format_version, kind: "choice_point", package: remainder.package, graph: remainder.graph, node: remainder.payload.id,
        payload: { id: pointId, key: "finish", placement: quayFinish, options: [
          { ...branch("vouch", "dock"), id: vouchId, visible_if: { kind: "read", scope: "shared", name: "trust" } },
          { ...branch("leave", "ferry"), id: leaveId },
        ] },
      });
      const passage = checkedRecord(api, {
        ...remainder, choice_order: [pointId], payload: { ...remainder.payload, data: { ...remainderPassage, choice_points: [] } },
      });
      const locale = (language: HostedBookLanguage) => {
        const currentLocale = draft.documents[language];
        const quay = insertChoiceMarker(currentLocale.quay, { blockId: quayFinish, choicePointId: pointId, fallback: bodyText[language].marker });
        return { ...currentLocale, quay };
      };
      const documents = { en: locale("en"), "zh-Hans": locale("zh-Hans") };
      records = [...records.map(record => record === remainder ? passage : record), finish];
      draft = { revision: draft.revision + 1, documents };
      return structuredClone(draft);
    },
    async publish(input, beforeSwitch) {
      checkOpen();
      const publishRequest = request(input);
      checkedRevision(publishRequest.expectedRevision, draft.revision);
      if (current.edition.revision === draft.revision) return current.edition;
      const previous = current;
      const pendingDraft = draft;
      const candidate = compile(api, records, pendingDraft, labels, previous.edition.publication);
      let switched = false;
      try {
        await beforeSwitch?.(candidate.edition);
        checkOpen();
        if (draft !== pendingDraft || current !== previous) throw new HostedBookAuthoringError(409, "The book changed before publication could switch");
        records = candidate.records;
        current = candidate;
        editions.set(current.edition.publication.artifactId, current.edition);
        switched = true;
        return current.edition;
      } finally { if (!switched) candidate.edition.publication.free(); }
    },
    close() {
      if (closed) return;
      closed = true;
      minter.free();
      for (const edition of editions.values()) edition.publication.free();
      editions.clear();
    },
  };
}
