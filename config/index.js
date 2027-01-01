import * as dotenv from "dotenv";

dotenv.config();

// JAWSDB_URL comes in two forms:
// - a full address, mysql://user:password@host:3306/database, which is what Heroku sets when the JawsDB add-on is attached.
//   Everything is read from it. It also works without the mysql:// at the front.
// - a bare host name (the local .env), with the rest in DB_USER, DB_PASS and DB_SCHEMA.
// DB_USER, DB_PASS and DB_SCHEMA, when set, fill in anything the address leaves out.
const mysqlConnection = () => {
  const raw = (process.env.JAWSDB_URL ?? "").trim();
  // "user:password@host:3306/database" without the scheme is still a full address.
  const value = !/^[a-z]+:\/\//i.test(raw) && raw.includes("@") ? `mysql://${raw}` : raw;
  const fromVariables = { user: process.env.DB_USER, password: process.env.DB_PASS, database: process.env.DB_SCHEMA };

  if (!/^mysql:\/\//i.test(value)) {
    return { host: value, ...fromVariables };
  }

  const url = new URL(value);

  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username) || fromVariables.user,
    password: decodeURIComponent(url.password) || fromVariables.password,
    database: decodeURIComponent(url.pathname.replace(/^\//, "")) || fromVariables.database,
  };
};

export default {
  mysql: {
    connectionLimit: 10,
    ...mysqlConnection(),
  },
  keys: {
    jwt: process.env.JWT_SECRET,
  },
};
