import { useOperationHistory } from "../../context/DashboardDataContext";

export type FactRow={portfolio?:boolean;director?:boolean;category:string|null;name:string;incoming:boolean;count:number;kopecks:number};
export { budgetMonthKey } from "../../utils/budgetMonth";
const emptyRows: FactRow[] = [];
export function useOperationFact(month: string) {
  const { months, error } = useOperationHistory();
  const rows = months ? months[month] ?? emptyRows : null;
  const total = (incoming: boolean) =>
    (rows ?? emptyRows).reduce((sum, row) => row.incoming === incoming ? sum + row.kopecks : sum, 0) / 100;
  return { rows, months, error, income: total(true), expense: total(false) };
}
