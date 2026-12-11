export type Bot = {
  slug: string;
  name: string;
  version: string;
  title: string;
  description: { zh: string; en: string };
  category: string;
  tags: string[];
  author: { github: string };
  hosts: string[];
  url: string;
  sha256: string;
};

export const CATEGORY_LABELS: Record<string, string> = {
  "multi-bot": "多 Bot 协作",
  coding: "编程开发",
  writing: "写作内容",
  research: "研究资讯",
  assistant: "私人助理",
  email: "邮件日程",
  sales: "销售客户",
  ops: "企业运营",
  life: "家庭生活",
  learning: "学习教育",
  finance: "理财投资",
  design: "视频设计音频",
  travel: "旅行出行",
};

export const HOST_LABELS: Record<string, string> = {
  openbot: "OpenBot",
  dsh: "DS-Bot",
  orca: "Orca",
  generic: "通用",
};

export function installCommand(bot: Bot, host: string): string {
  return `npx -y github:thundeGG/botstaffs add ${bot.slug} --host ${host}`;
}