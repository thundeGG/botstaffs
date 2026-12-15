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
  marketing: "营销增长",
  "customer-support": "客户支持",
  product: "产品研发",
  research: "研究分析",
  legal: "法务采购",
  hr: "招聘与人才",
  ops: "企业运营",
  operations: "运营行政",
  life: "家庭生活",
  learning: "学习教育",
  finance: "财务订阅",
  design: "设计视频",
  travel: "旅行出行",
  coding: "编程开发",
  "multi-bot": "多 Bot 协作",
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