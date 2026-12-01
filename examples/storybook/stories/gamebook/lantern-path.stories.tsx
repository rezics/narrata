import type { Meta, StoryObj } from "@storybook/react-vite";
import { DemoFrame, gamebookOrigin } from "../demo-frame.tsx";

const meta = {
  title: "Gamebook/The Lantern Path",
  component: DemoFrame,
  args: { origin: gamebookOrigin },
} satisfies Meta<typeof DemoFrame>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OnlineReading: Story = {
  args: { title: "The Lantern Path online reading", path: "/?online" },
};
export const ColdHost: Story = {
  args: { title: "The Lantern Path cold host", path: "/?reference" },
};
