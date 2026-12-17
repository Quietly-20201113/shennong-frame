export type PagedRecordKey = number | string;

export interface CollectedPage<RecordType> {
  rows: RecordType[];
  total?: number;
  totalPages?: number;
  capacity?: number;
  done?: boolean;
}

export interface PagedCollectionProgress {
  loaded: number;
  pages: number;
  total?: number;
  totalPages?: number;
}

export interface PagedCollectionOptions<RecordType> {
  readPage: (context: { pageIndex: number; pageSize: number; signal?: AbortSignal }) => Promise<CollectedPage<RecordType>>;
  getKey: (record: RecordType) => PagedRecordKey;
  pageSize: number;
  maxPages: number;
  maxRecords: number;
  signal?: AbortSignal;
  onProgress?: (progress: PagedCollectionProgress) => void;
}

export interface PagedConsumptionOptions<RecordType> extends PagedCollectionOptions<RecordType> {
  consumePage: (rows: readonly RecordType[], progress: PagedCollectionProgress) => Promise<void> | void;
}

export interface PagedRecordBatch<RecordType> {
  rows: readonly RecordType[];
  progress: PagedCollectionProgress;
}

export type PagedCollectionErrorCode = 'invalid-page' | 'invalid-key' | 'duplicate-key' | 'incomplete' | 'changed-total' | 'limit';

export class PagedCollectionError extends Error {
  constructor(public readonly code: PagedCollectionErrorCode) {
    super(code);
    this.name = 'PagedCollectionError';
  }
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Collection cancelled', 'AbortError');
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export async function collectPagedRecords<RecordType>(options: PagedCollectionOptions<RecordType>): Promise<RecordType[]> {
  const records: RecordType[] = [];
  await consumePagedRecords({ ...options, consumePage: (rows) => { records.push(...rows); } });
  return records;
}

export async function consumePagedRecords<RecordType>(options: PagedConsumptionOptions<RecordType>): Promise<PagedCollectionProgress> {
  let progress: PagedCollectionProgress = { loaded: 0, pages: 0 };
  for await (const batch of iteratePagedRecordPages(options)) {
    await options.consumePage(batch.rows, batch.progress);
    checkAbort(options.signal);
    progress = batch.progress;
  }
  return progress;
}

export async function* iteratePagedRecordPages<RecordType>(
  options: PagedCollectionOptions<RecordType>,
): AsyncGenerator<PagedRecordBatch<RecordType>, void> {
  const { pageSize, maxPages, maxRecords, signal } = options;
  if (![pageSize, maxPages, maxRecords].every((value) => isNonNegativeInteger(value) && value > 0)) throw new PagedCollectionError('limit');
  const keys = new Set<PagedRecordKey>();
  let loaded = 0;
  let expectedTotal: number | undefined;
  let expectedPages: number | undefined;
  let expectedCapacity: number | undefined;

  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    checkAbort(signal);
    const page = await options.readPage({ pageIndex, pageSize, signal });
    checkAbort(signal);
    if (!page || !Array.isArray(page.rows) || (page.done !== undefined && typeof page.done !== 'boolean')) throw new PagedCollectionError('invalid-page');
    if (page.total !== undefined) {
      if (!isNonNegativeInteger(page.total)) throw new PagedCollectionError('invalid-page');
      if (expectedTotal !== undefined && page.total !== expectedTotal) throw new PagedCollectionError('changed-total');
      expectedTotal = page.total;
      if (expectedTotal > maxRecords) throw new PagedCollectionError('limit');
    } else if (expectedTotal !== undefined) throw new PagedCollectionError('changed-total');
    if (page.totalPages !== undefined) {
      if (!isNonNegativeInteger(page.totalPages)) throw new PagedCollectionError('invalid-page');
      if (expectedPages !== undefined && page.totalPages !== expectedPages) throw new PagedCollectionError('changed-total');
      expectedPages = page.totalPages;
      if (expectedPages > maxPages) throw new PagedCollectionError('limit');
    } else if (expectedPages !== undefined) throw new PagedCollectionError('changed-total');
    if (page.capacity !== undefined) {
      if (!isNonNegativeInteger(page.capacity) || page.capacity === 0 || page.capacity > pageSize || (expectedCapacity !== undefined && page.capacity !== expectedCapacity)) throw new PagedCollectionError('invalid-page');
      expectedCapacity = page.capacity;
    }
    if (expectedCapacity !== undefined && page.rows.length > expectedCapacity) throw new PagedCollectionError('invalid-page');
    if (loaded + page.rows.length > maxRecords) throw new PagedCollectionError('limit');
    for (const record of page.rows) {
      const key = options.getKey(record);
      if ((typeof key !== 'string' && typeof key !== 'number') || key === '' || (typeof key === 'number' && !Number.isSafeInteger(key))) throw new PagedCollectionError('invalid-key');
      if (keys.has(key)) throw new PagedCollectionError('duplicate-key');
      keys.add(key);
    }
    loaded += page.rows.length;
    if (expectedTotal !== undefined && loaded > expectedTotal) throw new PagedCollectionError('incomplete');
    const hasTotal = expectedTotal !== undefined;
    const hasPages = expectedPages !== undefined;
    const isLastPage = hasPages && (expectedPages === 0 ? pageIndex === 0 && loaded === 0 : pageIndex + 1 === expectedPages);
    const isComplete = hasTotal
      ? loaded === expectedTotal
      : hasPages ? isLastPage : page.done === true || (page.done === undefined && expectedCapacity !== undefined && page.rows.length < expectedCapacity);
    if (expectedPages !== undefined && ((expectedPages === 0 && loaded !== 0) || pageIndex + 1 > Math.max(1, expectedPages) || isComplete !== isLastPage)) throw new PagedCollectionError('incomplete');
    if ((page.done === true && !isComplete) || (page.done === false && isComplete)) throw new PagedCollectionError('incomplete');
    if (!isComplete && (page.rows.length === 0 || (!hasPages && page.done === undefined && (expectedCapacity === undefined || page.rows.length < expectedCapacity)))) throw new PagedCollectionError('incomplete');
    const progress: PagedCollectionProgress = { loaded, pages: expectedPages === 0 ? 0 : pageIndex + 1, total: expectedTotal, ...(hasPages ? { totalPages: expectedPages } : {}) };
    // Yielding keeps the next request behind the caller's row conversion and writer.
    yield { rows: page.rows, progress };
    checkAbort(signal);
    options.onProgress?.(progress);
    checkAbort(signal);
    if (isComplete) return;
  }
  throw new PagedCollectionError('limit');
}
