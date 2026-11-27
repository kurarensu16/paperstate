interface PaperstateLogoProps {
  size?: number;
  className?: string;
}

export function PaperstateLogo({
  size = 16,
  className = "",
}: PaperstateLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.5 3.25H13.75L18.75 8.25V19.25C18.75 20.0784 18.0784 20.75 17.25 20.75H6.5C5.67157 20.75 5 20.0784 5 19.25V4.75C5 3.92157 5.67157 3.25 6.5 3.25Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M13.5 3.5V8.5H18.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 13H15.25"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M8.5 16.5H13"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
