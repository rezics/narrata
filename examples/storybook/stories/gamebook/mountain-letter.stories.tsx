import type { Meta, StoryObj } from "@storybook/react-vite";
import { DemoFrame, gamebookOrigin } from "../demo-frame.tsx";

const meta = {
  title: "Gamebook/Mountain Letter",
  component: DemoFrame,
  args: { origin: gamebookOrigin },
} satisfies Meta<typeof DemoFrame>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LocalPack: Story = {
  args: { title: "Mountain Letter local pack", path: "/" },
};
