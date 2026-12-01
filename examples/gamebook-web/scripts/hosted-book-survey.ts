import type { GraphSource, OptionSource } from "@rezics/narrata/server";
import type { HostedBookLanguage, HostedBookTocEntry } from "./hosted-book-source.ts";
import { branch, ref } from "./hosted-book-scenes.ts";

type Text = Readonly<Record<HostedBookLanguage, string>>;
interface SurveyChapter {
  readonly id: string;
  readonly title: Text;
  readonly opening: Text;
  readonly closing: Text;
  readonly options: readonly OptionSource[];
}

export interface HarborSurvey {
  readonly chapters: readonly SurveyChapter[];
  readonly graphs: Readonly<Record<string, GraphSource>>;
  readonly toc: HostedBookTocEntry;
  readonly labels: Readonly<Record<HostedBookLanguage, Readonly<Record<string, string>>>>;
}

const hubId = "survey-log";
const districtSize = 32;
const text = (en: string, chinese: string): Text => ({ en, "zh-Hans": chinese });
const checkpointNumber = (ordinal: number) => String(ordinal).padStart(4, "0");
const checkpointId = (ordinal: number) => `survey-${checkpointNumber(ordinal)}`;
const districtTitle = (district: number) => text(`District ${district}`, `第 ${district} 区`);
const checkpointTitle = (ordinal: number) => text(`Checkpoint ${checkpointNumber(ordinal)}`, `巡检点 ${checkpointNumber(ordinal)}`);
const returnToQuay = text("Finish the survey here", "在这里结束巡检");
const observations = [
  text("A loose shackle rattled against the pier.", "一只松脱的卸扣在栈桥边磕磕作响。"),
  text("A yellow float drifted inside the channel markers.", "一只黄色浮标漂到了航道标记线内。"),
  text("Fresh salt covered the hinges of the tide gate.", "潮门铰链上蒙了一层新结的盐霜。"),
  text("A lamp was burning over an empty berth.", "一处空泊位的上方还亮着灯。"),
] as const;

export function surveyAnchors(id: string) {
  return { opening: `${id}-opening`, marker: `${id}-choice`, closing: `${id}-closing` };
}

function passage(chapter: SurveyChapter): GraphSource["nodes"][string] {
  const { id, options } = chapter;
  const { opening, marker } = surveyAnchors(id);
  return { type_id: "narrata.passage", data: {
    title: ref(`chapter.${id}`), body: { unit: ref(id), first: opening, last: marker },
    choice_points: [{ key: id, placement: marker, options: [...options] }],
  } };
}

function closing(id: string): GraphSource["nodes"][string] {
  return { type_id: "narrata.passage", data: { body: { unit: ref(id), first: surveyAnchors(id).closing }, next: "back" } };
}

function graph(entry: string, nodes: GraphSource["nodes"]): GraphSource {
  return { entry, shared: {}, outcomes: ["back"], nodes: { ...nodes, back: { type_id: "narrata.return", data: { outcome: "back" } } } };
}

/** Generate the hub and every checkpoint from one bounded, deterministic input. */
export function generateHarborSurvey(chapterCount: number): HarborSurvey | undefined {
  if (chapterCount === 0) return undefined;
  const checkpointCount = chapterCount - 1;
  const labels: Record<HostedBookLanguage, Record<string, string>> = { en: {}, "zh-Hans": {} };
  const chapters: SurveyChapter[] = [];
  const districts: HostedBookTocEntry[] = [];
  const graphs: Record<string, GraphSource> = {};
  const hubNodes: GraphSource["nodes"] = {};
  const hubOptions: OptionSource[] = [];
  function remember(key: string, value: Text) {
    labels.en[key] = value.en;
    labels["zh-Hans"][key] = value["zh-Hans"];
  }
  function option(key: string, target: string, label: Text) {
    remember(`option.${key}`, label);
    return branch(key, target);
  }
  function add(chapter: SurveyChapter, nodes: GraphSource["nodes"]) {
    chapters.push(chapter);
    remember(`chapter.${chapter.id}`, chapter.title);
    nodes[chapter.id] = passage(chapter);
    nodes[`finish-${chapter.id}`] = closing(chapter.id);
    return { kind: "chapter", id: chapter.id, title: chapter.title } satisfies HostedBookTocEntry;
  }

  for (let first = 1; first <= checkpointCount; first += districtSize) {
    const district = districts.length + 1;
    const group = `survey-district-${district}`;
    const nodes: GraphSource["nodes"] = {};
    const children: HostedBookTocEntry[] = [];
    const last = Math.min(first + districtSize - 1, checkpointCount);
    for (let ordinal = first; ordinal <= last; ordinal++) {
      const id = checkpointId(ordinal);
      const options: OptionSource[] = [];
      if (ordinal < last) options.push(option("next-" + id, checkpointId(ordinal + 1), text("Inspect the next checkpoint", "巡检下一站")));
      if (ordinal + 2 <= last) options.push(option("skip-" + id, checkpointId(ordinal + 2), text("Take the shortcut", "抄近路跳过一站")));
      options.push(option("finish-" + id, "finish-" + id, returnToQuay));
      const observation = observations[(ordinal - 1) % observations.length] ?? observations[0];
      const marker = checkpointNumber(ordinal);
      children.push(add({
        id, title: checkpointTitle(ordinal),
        opening: text(`At checkpoint ${marker}, you opened the survey log. ${observation.en}`,
          `到了巡检点 ${marker}，你翻开巡检簿。${observation["zh-Hans"]}`),
        closing: text(`You signed off at checkpoint ${marker} and closed the survey log.`,
          `你在巡检点 ${marker} 签完字，合上巡检簿。`),
        options,
      }, nodes));
    }
    graphs[group] = graph(checkpointId(first), nodes);
    hubOptions.push(option(group, group, text(`Start in district ${district}`, `从第 ${district} 区开始`)));
    hubNodes[group] = { type_id: "narrata.call", data: { target: { kind: "local", graph: group }, on_return: { back: "back" } } };
    districts.push({ kind: "section", id: group, title: districtTitle(district), children });
  }
  hubOptions.push(option("finish-survey-log", "finish-survey-log", returnToQuay));
  const hub = add({
    id: hubId, title: text("Survey log", "巡检簿"),
    opening: text("The harbor survey is divided into districts. Where will you start?", "港区巡检按区域划分。你打算从哪里开始？"),
    closing: text("You put the survey log back on its hook by the water.", "你把巡检簿挂回水边的挂钩。"),
    options: hubOptions,
  }, hubNodes);
  graphs.survey = graph(hubId, hubNodes);
  remember("option.enter-survey", text("Open the harbor survey", "打开港区巡检路线"));
  return { chapters, graphs, labels, toc: { kind: "section", id: "harbor-survey",
    title: text("Harbor survey", "港区巡检"), children: [hub, ...districts] } };
}
