export type Role = "employee" | "manager" | "owner";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type Article = {
  id: string;
  title: string;
  category: string;
  body: string;
  source: string;
  addedByName: string;
  updatedAt: string;
};

export type Gap = {
  id: string;
  question: string;
  askedAt: string;
};

export type Discount = {
  name: string;
  code: string;
  pct: number | null;
  amt: number | null;
  description: string;
};

export type PriceItem = {
  code: string;
  name: string;
  category: string;
  price: number;
  memberPrice: number | null;
  description: string;
  warranty: string;
  checkMember: boolean;
  sortKey: number;
};

export type PricebookMeta = {
  source: string;
  exportedAt: string | null;
  count: number;
  parts: number;
  discounts: Discount[];
  updatedAt: string | null;
  updatedBy: string;
};

export type Pricebook = {
  meta: PricebookMeta;
  items: PriceItem[];
};

export type ArticleInput = {
  title: string;
  category: string;
  body: string;
  source: string;
};

export type SeedArticle = {
  title: string;
  category: string;
  body: string;
  source: string;
  addedByName: string;
  updatedAt: string;
};
