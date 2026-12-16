import { campusRequest } from './campus-api';

type Operation = 'insert' | 'upsert' | 'delete';
// Each screen owns the shape of its selected columns. The server checks the projection before running it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type ApiResult<T> = { data: T | null; error: { message: string } | null };
type Filter = { column: string; operator: 'eq' | 'gte' | 'lte' | 'in'; value: unknown };

async function request<T>(path: string, body: object): Promise<ApiResult<T>> {
  try {
    const result = await campusRequest<{ data: T }>('/academics' + path, body);
    return { data: result.data, error: null };
  } catch (error) {
    return { data: null, error: { message: (error as Error).message } };
  }
}

class AcademicSelection implements PromiseLike<ApiResult<Row[]>> {
  private schoolId: unknown;
  private filters: Filter[] = [];
  private sorts: { column: string; ascending: boolean }[] = [];
  private rowLimit?: number;

  constructor(private readonly resource: string, private readonly projection: string) {}

  eq(column: string, value: unknown) {
    if (column === 'school_id') this.schoolId = value;
    else this.filters.push({ column, operator: 'eq', value });
    return this;
  }

  in(column: string, value: unknown[]) {
    this.filters.push({ column, operator: 'in', value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.filters.push({ column, operator: 'gte', value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.filters.push({ column, operator: 'lte', value });
    return this;
  }

  order(column: string, { ascending = true } = {}) {
    this.sorts.push({ column, ascending });
    return this;
  }

  limit(value: number) {
    this.rowLimit = value;
    return this;
  }

  private run() {
    const studentProjection = /(?:,\s*)?students!inner\(id,\s*student_id,\s*first_name,\s*last_name\)/;
    const columns = this.projection.replace(studentProjection, '').split(',').map((field) => field.trim());
    return request<Row[]>('/read/' + this.resource, {
      schoolId: this.schoolId, columns, filters: this.filters, order: this.sorts, limit: this.rowLimit,
      students: studentProjection.test(this.projection),
    });
  }

  then<S = ApiResult<Row[]>, F = never>(
    resolve?: ((result: ApiResult<Row[]>) => S | PromiseLike<S>) | null,
    reject?: ((reason: unknown) => F | PromiseLike<F>) | null,
  ) {
    return this.run().then(resolve, reject);
  }
}

function change(resource: string, operation: Exclude<Operation, 'delete'>, values: Record<string, unknown>) {
  const { school_id: schoolId, ...record } = values;
  return request<null>('/change/' + resource, { operation, schoolId, record });
}

export const academicApi = {
  from(resource: string) {
    return {
      select(columns: string) { return new AcademicSelection(resource, columns); },
      insert(values: Record<string, unknown>) { return change(resource, 'insert', values); },
      upsert(values: Record<string, unknown>) { return change(resource, 'upsert', values); },
      remove(schoolId: string, id: string) { return request<null>('/change/' + resource, { operation: 'delete', schoolId, id }); },
    };
  },
  saveStaff(schoolId: string, record: Record<string, unknown>, id: string | undefined, assignTeacher: boolean) {
    return request<null>('/staff', { schoolId, record, id, assignTeacher });
  },
  rpc<T = number>(action: string, args: Record<string, unknown>) {
    return request<T>('/action/' + action, args);
  },
};
