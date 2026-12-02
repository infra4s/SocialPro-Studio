import { ImageIcon, PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { isVideo, useSignedUrl } from "@/lib/media";

export function MediaThumb({
  path,
  mediaType,
  className,
}: {
  path?: string | null | undefined;
  mediaType?: string | null | undefined;
  className?: string | undefined;
}) {
  const { data: url } = useSignedUrl(path);

  if (!path || !url) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-md bg-muted text-muted-foreground",
          className ?? "h-12 w-12",
        )}
      >
        <ImageIcon className="h-4 w-4" />
      </div>
    );
  }

  if (isVideo(mediaType)) {
    return (
      <div className={cn("relative overflow-hidden rounded-md bg-black", className ?? "h-12 w-12")}>
        <video src={url} className="h-full w-full object-cover" muted playsInline />
        <PlayCircle className="absolute inset-0 m-auto h-5 w-5 text-white/80" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt=""
      className={cn("rounded-md object-cover", className ?? "h-12 w-12")}
      loading="lazy"
    />
  );
}
