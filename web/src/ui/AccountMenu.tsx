import Link from "next/link";

export function AccountMenu({ name }: { name: string }) {
  return (
    <>
      <Link className="link" href="/home">
        Conversations
      </Link>
      <Link className="link" href="/account">
        {name}
      </Link>
    </>
  );
}
