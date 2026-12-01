import type { GraphSource, OptionSource } from "@rezics/narrata/server";
import { harborStops } from "../src/hosted-book/catalogue.ts";

type Stop = (typeof harborStops)[number] | "signal";
type SceneLine = "title" | "enter" | "opening" | "help" | "leave" | "closing";
type SceneCopy = Readonly<Record<SceneLine, { readonly en: string; readonly "zh-Hans": string }>>;

const copy = {
  pilot: {
    title: { en: "The pilot house", "zh-Hans": "引航室" },
    enter: { en: "Visit the pilot house", "zh-Hans": "去引航室" },
    opening: { en: "Crosswinds had erased two bearings from the pilot's board. A tug was already coming through the gap.", "zh-Hans": "横风把引航板上的两个方位擦模糊了。一艘拖船已经驶进狭窄的航道。" },
    help: { en: "Mark the bearings again", "zh-Hans": "重新标上方位" },
    leave: { en: "Leave the chart to the pilot", "zh-Hans": "把海图留给引航员" },
    closing: { en: "The pilot called the next heading over the radio. You let the door close before the reply came.", "zh-Hans": "引航员用无线电报了下一段航向。你掩上门时，回话还没传来。" },
  },
  tide: {
    title: { en: "The tide station", "zh-Hans": "验潮站" },
    enter: { en: "Check the tide station", "zh-Hans": "去验潮站看看" },
    opening: { en: "The tide gauge stuttered at the top of every wave. Its keeper asked for a second reading from the steps.", "zh-Hans": "每次浪头抬高，潮位计的指针就卡一下。值班员请你到台阶上再读一次水位。" },
    help: { en: "Read the water from the steps", "zh-Hans": "到台阶上读水位" },
    leave: { en: "Let the keeper take the reading", "zh-Hans": "让值班员去读数" },
    closing: { en: "Someone chalked the new waterline on the wall. You followed the dry step back.", "zh-Hans": "有人在墙上用粉笔标了新的水线。你踩着还干的那级台阶走了回去。" },
  },
  workshop: {
    title: { en: "The rope workshop", "zh-Hans": "绳索工坊" },
    enter: { en: "Stop at the rope workshop", "zh-Hans": "顺路去绳索工坊" },
    opening: { en: "A spool had split on the workbench. The rope maker wedged it in place with his foot.", "zh-Hans": "工作台上的线轴裂开了。绳匠用脚把它抵在原处。" },
    help: { en: "Hold the spool steady", "zh-Hans": "帮忙扶稳线轴" },
    leave: { en: "Leave the rope maker to it", "zh-Hans": "让绳匠自己处理" },
    closing: { en: "The spool turned again. You brushed the loose hemp from your coat at the door.", "zh-Hans": "线轴又转了起来。你在门口拍掉衣襟上沾着的麻丝。" },
  },
  records: {
    title: { en: "The harbor records room", "zh-Hans": "港务档案室" },
    enter: { en: "Look in the records room", "zh-Hans": "去档案室看看" },
    opening: { en: "Two arrivals had the same berth on the register. One of the names belonged to a boat already out at sea.", "zh-Hans": "登记簿上有两艘船分到了同一个泊位。其中一艘明明已经出了海。" },
    help: { en: "Find the outbound entry", "zh-Hans": "找出那条离港记录" },
    leave: { en: "Leave the register with the clerk", "zh-Hans": "把登记簿留给办事员" },
    closing: { en: "The clerk shut the register and set a brass weight on its cover. The room went quiet.", "zh-Hans": "办事员合上登记簿，把一块铜镇纸压在封面上。屋里安静下来。" },
  },
  signal: {
    title: { en: "The signal room", "zh-Hans": "信号室" },
    enter: { en: "Follow the bell to the signal room", "zh-Hans": "循着铃声去信号室" },
    opening: { en: "The signal bell stopped as you reached the upper deck. A note from the tug was still rattling in the tube.", "zh-Hans": "你走上上层甲板时，铃声停了。拖船送来的纸条还在传声管里抖动。" },
    help: { en: "Relay the message", "zh-Hans": "转达纸条上的消息" },
    leave: { en: "Leave the message in the tube", "zh-Hans": "把纸条留在管里" },
    closing: { en: "The bell gave one last ring. You stepped back down the ladder.", "zh-Hans": "铃最后响了一声。你顺着梯子往下走。" },
  },
} satisfies Record<Stop, SceneCopy>;

export const hostedBookProvider = "hosted-book";
export const ref = (key: string) => ({ provider: hostedBookProvider, key });
export const branch = (key: string, target: string): OptionSource => ({ key, label: ref(`option.${key}`), outcome: { kind: "branch", target } });
export function earnTrust(option: OptionSource): OptionSource {
  return { ...option, effects: [{ target: { scope: "shared", name: "trust" }, value: { kind: "literal", value: true } }] };
}

export const harborScenes = ([...harborStops, "signal"] as const).map(id => {
  const text = copy[id];
  const opening = `${id}-opening`;
  const marker = `${id}-choice`;
  const closing = `${id}-closing`;
  const point = `${id}-decision`;
  const graph: GraphSource = {
    entry: "arrive", shared: { trust: "bool" }, outcomes: ["back"], nodes: {
      arrive: { type_id: "narrata.passage", data: {
        title: ref(`chapter.${id}`), body: { unit: ref(id), first: opening, last: marker },
        choice_points: [{ key: point, placement: marker, options: [
          earnTrust(branch(`${id}-help`, "depart")), branch(`${id}-leave`, "depart"),
        ] }],
      } },
      depart: { type_id: "narrata.passage", data: { body: { unit: ref(id), first: closing }, next: "back" } },
      back: { type_id: "narrata.return", data: { outcome: "back" } },
    },
  };
  return { id, text, point, opening, marker, closing, graph, enter: branch(`enter-${id}`, `call-${id}`) };
});
