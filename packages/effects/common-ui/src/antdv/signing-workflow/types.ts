export type ShennongSigningValue = number | string;

export interface ShennongSigningOption {
  disabled?: boolean;
  label: string;
  value: ShennongSigningValue;
}

export interface ShennongSigningFieldPlacement {
  height?: number;
  key: string;
  keyword: string;
  label: string;
  offsetX?: number;
  offsetY?: number;
  width?: number;
}

export interface ShennongSigningRole {
  fieldPlacement: ShennongSigningFieldPlacement;
  key: string;
  label: string;
  loading?: boolean;
  options: ShennongSigningOption[];
  order: number;
  placeholder?: string;
  required?: boolean;
}

export type ShennongSigningSelection = Record<
  string,
  ShennongSigningValue | undefined
>;

export type ShennongSigningStage =
  | 'error'
  | 'idle'
  | 'preparing'
  | 'submitting'
  | 'success';

export interface ShennongSigningWorkflowProps {
  errorMessage?: string;
  loading?: boolean;
  modelValue: ShennongSigningSelection;
  roles: ShennongSigningRole[];
  stage?: ShennongSigningStage;
  submitting?: boolean;
}

export interface SigningLaunchWorkflowOptions<Selection, Document, Result> {
  prepareDocuments: (selection: Selection) => Promise<Document[]>;
  submit: (context: {
    documents: Document[];
    selection: Selection;
  }) => Promise<Result>;
  validate?: (selection: Selection) => Promise<string | void> | string | void;
}
