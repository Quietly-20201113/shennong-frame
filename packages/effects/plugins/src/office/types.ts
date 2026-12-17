export type WordInline =
  | { type: 'text'; text: string; bold?: boolean; fontSizePt?: number }
  | {
      type: 'image';
      bytes: Uint8Array;
      format: 'png' | 'jpeg';
      widthPx: number;
      heightPx: number;
      alt?: string;
    };

export type WordParagraph = {
  type: 'paragraph';
  children: WordInline[];
  alignment?: 'left' | 'center' | 'right';
};

export type WordBlock =
  | WordParagraph
  | {
      type: 'table';
      columnWidthsPercent: number[];
      rows: { cells: { children: WordParagraph[]; columnSpan?: number }[] }[];
      borders?: boolean;
    };

export type WordDocument = {
  title: string;
  fontFamily?: string;
  pages: {
    size: 'A4';
    orientation: 'portrait' | 'landscape';
    marginsMm: { top: number; right: number; bottom: number; left: number };
    blocks: WordBlock[];
  }[];
};

export type WordGenerationOptions = { signal?: AbortSignal };

export type WordImageInput = { bytes: Uint8Array; format: 'png' | 'jpeg' };
export type WordImageDimensions = {
  widthPx: number;
  heightPx: number;
  format: WordImageInput['format'];
};
