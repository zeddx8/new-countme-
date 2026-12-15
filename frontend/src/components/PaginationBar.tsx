interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (nextPage: number) => void;
}

export default function PaginationBar({ page, pageSize, totalCount, onPageChange }: PaginationBarProps) {
  const totalPages = Math.ceil(totalCount / pageSize);
  if (totalPages <= 1) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalCount);

  return (
    <div style={{
      padding: '0.875rem 1.5rem',
      borderTop: '1px solid #E2E8F0',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: '1rem',
      flexWrap: 'wrap',
      backgroundColor: '#F8FAFC',
      fontSize: '0.82rem',
      color: 'var(--text-secondary)',
    }}>
      <span>Showing {start}–{end} of {totalCount}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}
        >
          Previous
        </button>
        <span style={{ fontWeight: 600 }}>Page {page} of {totalPages}</span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}
        >
          Next
        </button>
      </div>
    </div>
  );
}
