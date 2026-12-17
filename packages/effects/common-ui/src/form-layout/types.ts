export interface ShennongFormGridProps {
  columnGap?: number;
  maxColumns?: number;
  minFieldWidth?: number;
  resizeUpdateMode?: 'sync' | 'frame';
  rowGap?: number;
}

export interface ShennongFormGridItemProps {
  rowStart?: boolean;
  span?: number | 'full';
}
