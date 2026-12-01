import type { Meta, StoryObj } from "@storybook/react-vite";
import { DemoFrame, visualNovelOrigin } from "../demo-frame.tsx";

const meta = {
  title: "Visual Novel/Reference",
  component: DemoFrame,
  args: { origin: visualNovelOrigin },
} satisfies Meta<typeof DemoFrame>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Player: Story = {
  args: { title: "Visual novel player", path: "/" },
};
export const Editor: Story = {
  args: { title: "Visual novel editor", path: "/author" },
};
