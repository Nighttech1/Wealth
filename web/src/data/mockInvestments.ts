import { Briefcase, LineChart } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface InvestmentPosition {
  id: string;
  name: string;
  valueRub: number;
  metric: string;
  icon: LucideIcon;
  allocationPercent: number;
}

export interface InvestmentsData {
  totalValue: number;
  changePercent: number;
  currency: string;
  positions: InvestmentPosition[];
}

export const mockInvestments: InvestmentsData = {
  totalValue: 186_200,
  changePercent: 9.1,
  currency: "RUB",
  positions: [
    {
      id: "iis",
      name: "ИИС",
      valueRub: 92_000,
      metric: "+12.5% IRR",
      icon: Briefcase,
      allocationPercent: 49.4,
    },
    {
      id: "index",
      name: "Индексный портфель",
      valueRub: 94_200,
      metric: "+9.1% YTD",
      icon: LineChart,
      allocationPercent: 50.6,
    },
  ],
};
