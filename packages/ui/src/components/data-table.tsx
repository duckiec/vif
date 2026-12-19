import {
  type ColumnDef,
  columnVisibilityFeature,
  createSortedRowModel,
  flexRender,
  type RowData,
  type RowSelectionState,
  rowSelectionFeature,
  rowSortingFeature,
  type SortingState,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  LoaderCircle,
  MoreHorizontal,
  X,
} from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { defaultLabels } from "../defaults.js";
import { cn } from "../utils.js";
import { EmptyState } from "./empty-state.js";
import { Popover } from "./popover.js";
import { SegmentedControl } from "./segmented-control.js";
import { Skeleton } from "./skeleton.js";

const features = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
  },
});

type Features = typeof features;

export type DataTableAlign = "left" | "center" | "right";
export type DataTableDensity = "comfortable" | "compact";

export interface DataTableColumn<TData> {
  id: string;
  header: ReactNode;
  accessor?: keyof TData | ((row: TData) => unknown);
  cell?: (row: TData) => ReactNode;
  align?: DataTableAlign;
  numeric?: boolean;
  sortable?: boolean;
  hideable?: boolean;
  width?: string | number;
}

export interface DataTableProps<TData extends RowData> {
  data: ReadonlyArray<TData>;
  columns: ReadonlyArray<DataTableColumn<TData>>;
  getRowId: (row: TData) => string;
  caption: string;
  selectable?: boolean;
  initialSelection?: RowSelectionState;
  onSelectionChange?: (selection: RowSelectionState) => void;
  initialSorting?: SortingState;
  density?: DataTableDensity;
  onDensityChange?: (density: DataTableDensity) => void;
  onRowActivate?: (row: TData) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  loading?: boolean;
  loadingRows?: number;
  maxHeight?: string | number;
  className?: string;
}

function applyUpdater<T>(updater: T | ((old: T) => T), old: T): T {
  return typeof updater === "function" ? (updater as (old: T) => T)(old) : updater;
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  if (direction === "asc") {
    return <ArrowUp className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />;
  }
  if (direction === "desc") {
    return <ArrowDown className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />;
  }
  return <ArrowUpDown className="size-icon-sm text-ink-2" strokeWidth={1.75} aria-hidden="true" />;
}

interface TableCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  disabled?: boolean;
  onChange: () => void;
}

function TableCheckbox({
  checked,
  indeterminate = false,
  label,
  disabled,
  onChange,
}: TableCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <span className="inline-flex size-11 items-center justify-center">
      <input
        ref={ref}
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        onClick={(event) => event.stopPropagation()}
        className="vif-focus-ring size-5 cursor-pointer rounded-xs border border-line-strong bg-surface-sunken accent-accent disabled:cursor-not-allowed disabled:opacity-40"
      />
    </span>
  );
}

/**
 * Data table (DESIGN.md 7.28): sticky 40 px header, 44/52 rows, sortable
 * headers, 20 px selection column with a bulk bar, visibility/density menu,
 * cursor pagination, and in-body empty/loading states. Keyboard: arrows move
 * row focus, Home/End jump, Enter opens, Space selects.
 */
export function DataTable<TData extends RowData>({
  data,
  columns,
  getRowId,
  caption,
  selectable = false,
  initialSelection,
  onSelectionChange,
  initialSorting,
  density: controlledDensity,
  onDensityChange,
  onRowActivate,
  emptyTitle = defaultLabels.emptyTable,
  emptyDescription,
  emptyAction,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  loading = false,
  loadingRows = 5,
  maxHeight,
  className,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting ?? []);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>(initialSelection ?? {});
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({});
  const [internalDensity, setInternalDensity] = useState<DataTableDensity>("comfortable");
  const density = controlledDensity ?? internalDensity;
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const columnConfig = useMemo(
    () => new Map(columns.map((column) => [column.id, column])),
    [columns],
  );

  const tanstackColumns = useMemo<Array<ColumnDef<Features, TData>>>(() => {
    const definitions: Array<ColumnDef<Features, TData>> = columns.map((column) => {
      const accessor = column.accessor ?? column.id;
      return {
        id: column.id,
        accessorFn:
          typeof accessor === "function"
            ? accessor
            : (row: TData) => (row as Record<string, unknown>)[accessor as string],
        header: () => column.header,
        enableSorting: column.sortable ?? true,
        enableHiding: column.hideable ?? true,
        sortFn: column.numeric ? "basic" : "alphanumeric",
        cell: ({ row }) =>
          column.cell ? (
            column.cell(row.original)
          ) : (
            <span>{String(row.getValue(column.id) ?? "")}</span>
          ),
      } as ColumnDef<Features, TData>;
    });

    if (selectable) {
      definitions.unshift({
        id: "__select",
        header: ({ table }) => (
          <TableCheckbox
            label={defaultLabels.selectAll}
            checked={table.getIsAllRowsSelected()}
            indeterminate={table.getIsSomeRowsSelected()}
            onChange={() => table.toggleAllRowsSelected()}
          />
        ),
        cell: ({ row }) => (
          <TableCheckbox
            label={defaultLabels.selectRow}
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onChange={() => row.toggleSelected()}
          />
        ),
        enableSorting: false,
        enableHiding: false,
      } as ColumnDef<Features, TData>);
    }

    return definitions;
  }, [columns, selectable]);

  const table = useTable({
    features,
    columns: tanstackColumns,
    data,
    getRowId,
    state: {
      sorting,
      rowSelection,
      columnVisibility,
    },
    onSortingChange: (updater) => setSorting((current) => applyUpdater(updater, current)),
    onRowSelectionChange: (updater) => {
      setRowSelection((current) => {
        const next = applyUpdater(updater, current);
        onSelectionChange?.(next);
        return next;
      });
    },
    onColumnVisibilityChange: (updater) => {
      setColumnVisibility((current) => applyUpdater(updater, current));
    },
  });

  const rows = table.getRowModel().rows;
  const visibleColumnCount = table.getVisibleLeafColumns().length;
  const selectedCount = Object.keys(rowSelection).length;
  const rowHeight = density === "compact" ? "h-11" : "h-13";

  const updateDensity = (next: DataTableDensity) => {
    if (controlledDensity === undefined) {
      setInternalDensity(next);
    }
    onDensityChange?.(next);
  };

  const focusRow = (rowId: string) => {
    setFocusedRowId(rowId);
    rowRefs.current.get(rowId)?.focus();
  };

  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, index: number) => {
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault();
        const next = rows[index + 1];
        if (next) {
          focusRow(next.id);
        }
        break;
      }
      case "ArrowUp": {
        event.preventDefault();
        const previous = rows[index - 1];
        if (previous) {
          focusRow(previous.id);
        }
        break;
      }
      case "Home": {
        event.preventDefault();
        const first = rows[0];
        if (first) {
          focusRow(first.id);
        }
        break;
      }
      case "End": {
        event.preventDefault();
        const last = rows[rows.length - 1];
        if (last) {
          focusRow(last.id);
        }
        break;
      }
      case "Enter": {
        event.preventDefault();
        onRowActivate?.(rows[index]?.original as TData);
        break;
      }
      case " ": {
        event.preventDefault();
        rows[index]?.toggleSelected();
        break;
      }
      default:
        break;
    }
  };

  return (
    <div className={cn("overflow-hidden rounded-lg border border-line bg-surface", className)}>
      {selectable && selectedCount > 0 ? (
        <div className="flex h-10 items-center justify-between gap-3 border-b border-line bg-accent-soft px-3 text-sm text-ink">
          <span className="vif-tabular">{defaultLabels.selectedCount(selectedCount)}</span>
          <button
            type="button"
            onClick={() => {
              setRowSelection({});
              onSelectionChange?.({});
            }}
            className="vif-focus-ring inline-flex items-center gap-1 rounded-sm px-1 text-xs font-medium text-accent-hover hover:text-accent-press"
          >
            <X className="size-icon-sm" strokeWidth={1.75} aria-hidden="true" />
            {defaultLabels.clearSelection}
          </button>
        </div>
      ) : null}
      <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
        <table
          className="w-full border-collapse text-left"
          aria-label={caption}
          aria-busy={loading || undefined}
        >
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-sticky bg-surface">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const direction = header.column.getIsSorted();
                  const config = columnConfig.get(header.column.id);
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        header.column.getCanSort()
                          ? direction === "asc"
                            ? "ascending"
                            : direction === "desc"
                              ? "descending"
                              : "none"
                          : undefined
                      }
                      style={config?.width ? { width: config.width } : undefined}
                      className={cn(
                        "h-10 border-b border-line bg-surface px-3 text-xs font-medium text-ink-2",
                        config?.align === "right" && "text-right",
                        config?.align === "center" && "text-center",
                        header.column.id === "__select" && "w-12 px-0 text-center",
                      )}
                    >
                      {header.isPlaceholder ? null : header.column.id === "__select" ? (
                        flexRender(header.column.columnDef.header, header.getContext())
                      ) : header.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="vif-focus-ring -mx-1 inline-flex h-8 items-center gap-1 rounded-sm px-1 hover:bg-surface-sunken hover:text-ink"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <SortIcon direction={direction} />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: loadingRows }, (_, rowIndex) => (
                <tr
                  key={
                    // biome-ignore lint/suspicious/noArrayIndexKey: loading rows are static placeholders.
                    `skeleton-${rowIndex}`
                  }
                  className={rowHeight}
                >
                  {Array.from({ length: visibleColumnCount }, (_, cellIndex) => (
                    <td
                      key={
                        // biome-ignore lint/suspicious/noArrayIndexKey: loading cells are static placeholders.
                        `skeleton-cell-${cellIndex}`
                      }
                      className="border-b border-line px-3 last:border-0"
                    >
                      <Skeleton variant="text" width={cellIndex === 0 ? "70%" : "50%"} />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={visibleColumnCount}>
                  <EmptyState
                    icon={<MoreHorizontal className="size-icon-2xl" strokeWidth={1.5} />}
                    title={emptyTitle}
                    {...(emptyDescription !== undefined ? { description: emptyDescription } : {})}
                    {...(emptyAction !== undefined ? { primaryAction: emptyAction } : {})}
                    compact
                  />
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const selected = row.getIsSelected();
                return (
                  <tr
                    key={row.id}
                    ref={(node) => {
                      if (node) {
                        rowRefs.current.set(row.id, node);
                      } else {
                        rowRefs.current.delete(row.id);
                      }
                    }}
                    tabIndex={
                      focusedRowId === row.id || (focusedRowId === null && index === 0) ? 0 : -1
                    }
                    aria-selected={selectable ? selected : undefined}
                    data-selected={selected ? "true" : undefined}
                    onFocus={() => setFocusedRowId(row.id)}
                    onKeyDown={(event) => handleRowKeyDown(event, index)}
                    onClick={() => onRowActivate?.(row.original)}
                    className={cn(
                      "border-b border-line last:border-0 outline-none",
                      rowHeight,
                      "focus-visible:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset data-[selected=true]:bg-accent-soft/40",
                      onRowActivate && "cursor-pointer hover:bg-surface-sunken",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const config = columnConfig.get(cell.column.id);
                      return (
                        <td
                          key={cell.id}
                          className={cn(
                            "px-3 text-sm text-ink",
                            config?.align === "right" && "text-right",
                            config?.align === "center" && "text-center",
                            config?.numeric && "vif-tabular",
                            cell.column.id === "__select" && "w-12 px-0 text-center",
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2">
        {hasMore && onLoadMore ? (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="vif-focus-ring inline-flex h-11 items-center gap-2 rounded-sm px-2 text-sm font-medium text-accent hover:text-accent-hover disabled:opacity-40"
          >
            {loadingMore ? (
              <LoaderCircle
                className="size-icon-md animate-spin motion-reduce:animate-none"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : (
              <ChevronDown className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            )}
            {loadingMore ? defaultLabels.loading : defaultLabels.showMore}
          </button>
        ) : (
          <span />
        )}
        <Popover
          label={defaultLabels.tableOptions}
          trigger={
            <button
              type="button"
              aria-label={defaultLabels.tableOptions}
              className="vif-focus-ring flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-surface-sunken hover:text-ink"
            >
              <MoreHorizontal className="size-icon-lg" strokeWidth={1.75} aria-hidden="true" />
            </button>
          }
          className="w-64"
        >
          <div className="flex flex-col gap-3">
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-2">
                {defaultLabels.density}
              </p>
              <SegmentedControl
                label={defaultLabels.density}
                options={[
                  { value: "comfortable", label: defaultLabels.densityComfortable },
                  { value: "compact", label: defaultLabels.densityCompact },
                ]}
                value={density}
                onValueChange={(value) => updateDensity(value as DataTableDensity)}
                size="sm"
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-2">
                {defaultLabels.columns}
              </p>
              <div className="flex flex-col gap-2">
                {table
                  .getAllLeafColumns()
                  .filter((column) => column.getCanHide())
                  .map((column) => {
                    const config = columnConfig.get(column.id);
                    return (
                      <label
                        key={column.id}
                        className="flex min-h-11 items-center gap-2 text-sm text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={column.getIsVisible()}
                          onChange={() => column.toggleVisibility()}
                          className="vif-focus-ring size-5 rounded-xs accent-accent"
                        />
                        {config?.header}
                      </label>
                    );
                  })}
              </div>
            </div>
          </div>
        </Popover>
      </div>
    </div>
  );
}
