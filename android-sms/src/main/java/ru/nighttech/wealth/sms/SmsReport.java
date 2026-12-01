package ru.nighttech.wealth.sms;

import android.content.Context;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

final class SmsReport extends BaseAdapter {
    private final List<String[]> rows = new ArrayList<>();
    private String previous;

    void show(String report, TextView title, TextView empty) {
        if (report.equals(previous)) return;
        previous = report;
        rows.clear();
        String[] lines = report.split("\\n");
        title.setText("Отчёт о проверке");
        String message = "Здесь появится результат проверки за выбранную дату или период.";
        if (!report.isEmpty()) {
            if (lines.length == 1) {
                message = report;
            } else {
                title.setText(lines[0].split(" · ", 2)[0]);
                for (int i = 1; i < lines.length; i++) {
                    String[] fields = lines[i].split(" · ", 3);
                    if (fields.length == 3) rows.add(fields);
                    else if (!rows.isEmpty()) rows.add(new String[]{"", "", lines[i]});
                    else message = lines[i];
                }
            }
        }
        empty.setText(message);
        notifyDataSetChanged();
    }

    public int getCount() { return rows.size(); }
    public String[] getItem(int position) { return rows.get(position); }
    public long getItemId(int position) { return position; }
    public boolean areAllItemsEnabled() { return false; }
    public boolean isEnabled(int position) { return false; }

    public View getView(int position, View recycled, ViewGroup parent) {
        Context context = parent.getContext();
        View row = recycled == null
                ? LayoutInflater.from(context).inflate(R.layout.report_row, parent, false) : recycled;
        String[] fields = getItem(position);
        ((TextView) row.findViewById(R.id.clock)).setText(fields[0]);
        ((TextView) row.findViewById(R.id.bank)).setText(fields[1]);
        TextView result = row.findViewById(R.id.result);
        result.setText(fields[2]);
        result.setTextColor(context.getColor("принято сервером".equals(fields[2]) ? R.color.aqua : R.color.muted));
        row.setBackgroundColor(context.getColor(position % 2 == 0 ? R.color.canvas : R.color.surface));
        return row;
    }
}
