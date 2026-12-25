import { describe, expect, it } from "vitest";
import { analyzeDiff, type DiffInput } from "../src/index.js";

function diff(files: DiffInput["files"]): DiffInput {
  return { files };
}

function file(path: string, lines: readonly string[]): DiffInput["files"][number] {
  return {
    path,
    addedLines: lines.map((text, index) => ({ line: index + 1, text })),
  };
}

describe("parameterized queries and ORM negatives", () => {
  it("does not flag parameterized queries and query builders in JS/TS", () => {
    const findings = analyzeDiff(
      diff([
        file("src/db/queries.ts", [
          'import { Pool } from "pg";',
          "const pool = new Pool();",
          'await pool.query("SELECT * FROM users WHERE id = $1", [userId]);',
          'await client.query({ text: "SELECT * FROM users WHERE email = $1", values: [email] });',
          'const stmt = db.prepare("SELECT * FROM users WHERE id = ?");',
          "stmt.get(userId);",
          'await knexOne.raw("SELECT * FROM users WHERE id = ?", [userId]);',
          'await knexTwo("users").select("*").where("id", userId);',
          'await prisma.user.findUnique({ where: { id: userId } });',
          "await prisma.$queryRaw`SELECT * FROM users WHERE id = ${userId}`;",
          'await User.findAll({ where: { id: userId } });',
          'await sequelize.query("SELECT * FROM users WHERE id = :id", { replacements: { id: userId } });',
          'await sql`SELECT * FROM users WHERE id = ${userId}`;',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("does not flag parameterized queries and ORMs in Python", () => {
    const findings = analyzeDiff(
      diff([
        file("scripts/queries.py", [
          "import sqlite3",
          "cursor = connection.cursor()",
          'cursor.execute("SELECT * FROM users WHERE id = %s", (user_id,))',
          'cursor.execute("SELECT * FROM users WHERE email = ?", (email,))',
          'cursor.executemany("INSERT INTO events (name) VALUES (%s)", rows)',
          "session.execute(select(User).where(User.id == user_id))",
          "session.query(User).filter(User.email == email).first()",
          "User.objects.filter(id=user_id).first()",
          'User.objects.raw("SELECT * FROM users WHERE id = %s", [user_id])',
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });

  it("does not flag prepared statements, query builders and method exec in PHP", () => {
    const findings = analyzeDiff(
      diff([
        file("app/queries.php", [
          "<?php",
          '$stmt = $pdo->prepare("SELECT * FROM users WHERE id = :id");',
          '$stmt->execute(["id" => $userId]);',
          '$insert = $pdo->prepare("INSERT INTO events (name) VALUES (?)");',
          "$insert->execute([$name]);",
          "$pdo->exec($sql);",
          "$connection->exec($migrationSql);",
          '$wpdb->prepare("SELECT * FROM wp_posts WHERE ID = %d", $postId);',
          '$wpdb->get_results($wpdb->prepare("SELECT * FROM wp_posts WHERE post_status = %s", $status));',
          'DB::table("users")->where("id", $userId)->first();',
          'DB::select("SELECT * FROM users WHERE id = ?", [$userId]);',
          'User::where("email", $email)->first();',
          "$qb = $entityManager->createQueryBuilder();",
          '$qb->select("u")->from(User::class, "u")->where("u.id = :id")->setParameter("id", $userId);',
          "$qb->getQuery()->getResult();",
        ]),
      ]),
    );

    expect(findings).toEqual([]);
  });
});
