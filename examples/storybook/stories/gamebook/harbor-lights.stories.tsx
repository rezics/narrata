import type { Meta, StoryObj } from "@storybook/react-vite";
import { DemoFrame, gamebookOrigin } from "../demo-frame.tsx";

const meta = {
  title: "Gamebook/Harbor Lights",
  component: DemoFrame,
  args: { origin: gamebookOrigin },
} satisfies Meta<typeof DemoFrame>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ChapterReader: Story = {
  args: { title: "Harbor Lights chapter reader", path: "/?hosted-book" },
};
export const InteractiveReading: Story = {
  args: { title: "Harbor Lights interactive reading", path: "/?hosted-book&view=play" },
};
export const ChoiceGraph: Story = {
  args: { title: "Harbor Lights choice graph", path: "/?hosted-book&view=graph" },
};
export const ChapterEditor: Story = {
  args: { title: "Harbor Lights chapter editor", path: "/?hosted-book&view=edit" },
};
