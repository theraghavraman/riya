// Small stroke icons drawn for this project.
import type { SVGProps } from "react";

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const UndoIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Icon>
);
export const HalfIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 5.5 7 4v6" /><path d="M5 10h4" /><path d="m17 4-10 16" /><path d="M14.5 15a2 2 0 1 1 3.4 1.4L14.5 20H19" /></Icon>
);
export const FlagIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></Icon>
);
export const FlipIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M7 4v16" /><path d="m4 7 3-3 3 3" /><path d="M17 20V4" /><path d="m14 17 3 3 3-3" /></Icon>
);
export const DownloadIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M12 4v11" /><path d="m7.5 10.5 4.5 4.5 4.5-4.5" /><path d="M5 19.5h14" /></Icon>
);
export const SoundOnIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4.5 4.5 0 0 1 0 6" /><path d="M18 6.5a8 8 0 0 1 0 11" /></Icon>
);
export const SoundOffIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="m16 9.5 5 5" /><path d="m21 9.5-5 5" /></Icon>
);
export const FirstIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M6 5v14" /><path d="m17 6-6 6 6 6" /></Icon>
);
export const PrevIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m14.5 6-6 6 6 6" /></Icon>
);
export const NextIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m9.5 6 6 6-6 6" /></Icon>
);
export const LastIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M18 5v14" /><path d="m7 6 6 6-6 6" /></Icon>
);
export const BulbIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M9 18h6" /><path d="M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" /></Icon>
);
export const EyeIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></Icon>
);
export const RetryIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4 4.5v4h4" /></Icon>
);
export const ForwardIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 12h13" /><path d="m13 6 6 6-6 6" /></Icon>
);
export const HeartIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" /></Icon>
);
