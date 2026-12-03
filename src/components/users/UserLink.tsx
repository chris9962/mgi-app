import Link from "next/link";
import { Fragment } from "react";

export type UserRef = { id: string; fullName: string };

// linked = can(viewer, "users"): người không mở được trang tài khoản thấy tên trần, như mgst-app.
export function UserLink({ user, linked }: { user: UserRef; linked: boolean }) {
  return linked ? (
    <Link href={`/users/${user.id}`} className="text-link hover:underline">
      {user.fullName}
    </Link>
  ) : (
    user.fullName
  );
}

export function UserLinks({ users, linked }: { users: UserRef[]; linked: boolean }) {
  return users.map((u, i) => (
    <Fragment key={u.id}>
      {i > 0 && ", "}
      <UserLink user={u} linked={linked} />
    </Fragment>
  ));
}
