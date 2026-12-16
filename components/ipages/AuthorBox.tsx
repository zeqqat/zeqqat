import Link from "next/link";
import { authorPath, type Author } from "../../lib/authors";

// The author's picture, or their first letter until they have one.
export function AuthorAvatar({ author, size = 48 }: { author: Author; size?: number }) {
  return (
    <span className="bl-au-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {author.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={author.image} alt="" width={size} height={size} />
      ) : (
        author.name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

// Under every post: who wrote it, one line on them, and their profile.
export function AuthorBox({ author }: { author: Author }) {
  return (
    <aside className="bl-au" aria-label="About the author">
      <AuthorAvatar author={author} />
      <div>
        <p className="bl-au-k">Written by</p>
        <p className="bl-au-n">
          <Link href={authorPath(author)} rel="author">
            {author.name}
          </Link>
        </p>
        <p className="bl-au-s">{author.short}</p>
      </div>
    </aside>
  );
}
