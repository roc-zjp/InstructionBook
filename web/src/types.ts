export interface TaxonomyEntry {
  name: string;
  aliases: string[];
}

export interface TocItem {
  title: string;
  page: number;
}

export interface PageMeta {
  page: number;
  file: string;
  width: number;
  height: number;
  sizeBytes: number;
  sourceHash?: string;
  hash?: string;
}

export interface ManualSummary {
  id: string;
  title: string;
  brand: string;
  category: string;
  models: string[];
  quality: "official_pdf" | "scanned" | "photo";
  hasGuide: boolean;
  pageCount: number;
  cover: string;
  keyPages: number[];
  toc: TocItem[];
  updatedAt: string;
}

export interface ManualMeta extends ManualSummary {
  sourceType: "images" | "pdf";
  avgOcrConfidence: number;
  lowConfidencePages: number[];
  pages: PageMeta[];
}

export interface SearchDocument {
  id: string;
  manualId: string;
  page: number;
  isGuide: boolean;
  title: string;
  brand: string;
  category: string;
  models: string;
  text: string;
}

export interface SearchIndex {
  generatedAt: string;
  manualCount: number;
  taxonomy: {
    brands: TaxonomyEntry[];
    categories: TaxonomyEntry[];
  };
  manuals: ManualSummary[];
  documents: SearchDocument[];
}

export type SearchScope = "all" | "model" | "brand" | "category" | "error";

export interface SearchHit {
  manual: ManualSummary;
  score: number;
  matchedModels: string[];
  matchTags: string[];
  matchedPages: {
    page: number;
    isGuide: boolean;
    snippet: string;
  }[];
}
