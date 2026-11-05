import React, { useState, useMemo } from 'react';
import { DataTablePayload } from '../../state/useWorkspaceStore';

interface TableRendererProps {
  data: DataTablePayload;
  title?: string;
}

export const TableRenderer: React.FC<TableRendererProps> = ({ data, title = 'Structured Scan Findings' }) => {
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  const filteredRows = useMemo(() => {
    let rows = data.rows;
    if (filterText.trim()) {
      const q = filterText.toLowerCase();
      rows = rows.filter((r) => r.some((c) => String(c).toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      rows = [...rows].sort((a, b) => {
        const valA = a[sortCol] || '';
        const valB = b[sortCol] || '';
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
    }
    return rows;
  }, [data.rows, filterText, sortCol, sortAsc]);

  const handleSort = (idx: number) => {
    if (sortCol === idx) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(idx);
      setSortAsc(true);
    }
  };

  const exportCsv = () => {
    const csvContent = [
      data.columns.join(','),
      ...filteredRows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `findings_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="table-renderer-card" data-testid="table-renderer">
      <div className="table-renderer-toolbar">
        <span style={{ fontSize: '11px', fontWeight: 600, color: '#e2e8f0' }}>{title}</span>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input
            type="search"
            className="table-filter-input"
            placeholder="Filter table rows..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          <button type="button" className="table-export-btn" onClick={exportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      <div className="table-scroll-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {data.columns.map((col, idx) => (
                <th key={idx} onClick={() => handleSort(idx)}>
                  {col} {sortCol === idx ? (sortAsc ? '▲' : '▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={data.columns.length} style={{ textAlign: 'center', color: '#64748b' }}>
                  No matching rows found.
                </td>
              </tr>
            ) : (
              filteredRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => {
                    const isStatus = ['OPEN', 'FILTERED', 'CLOSED'].includes(cell.toUpperCase());
                    return (
                      <td key={cIdx}>
                        {isStatus ? (
                          <span className={`status-badge ${cell.toLowerCase()}`}>{cell}</span>
                        ) : (
                          cell
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
