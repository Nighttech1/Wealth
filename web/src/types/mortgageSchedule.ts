/** Помесячное расписание ипотеки для варианта «Недвижимость» в сравнении */
export interface MortgageScheduleRow {
  period: string;
  propertyValuePlan: number;
  propertyValueFact: number;
  mortgagePaymentPlan: number;
  mortgagePaymentFact: number;
  loanBodyPlan: number;
  loanBodyFact: number;
}
