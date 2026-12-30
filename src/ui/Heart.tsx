export const Heart = ({ full }: { full: boolean }) => (
  <svg className="heart" viewBox="0 0 24 24" data-full={full} aria-hidden="true">
    <path d="M12 20.5 4.2 12.9a5 5 0 0 1 0-7.2 5.1 5.1 0 0 1 7.2 0l.6.7.6-.7a5.1 5.1 0 0 1 7.2 0 5 5 0 0 1 0 7.2Z" />
  </svg>
)
