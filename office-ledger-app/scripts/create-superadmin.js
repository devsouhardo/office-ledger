/* eslint-disable @typescript-eslint/no-require-imports */
const { loadLocalEnv } = require("./load-env.cjs");
const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");

loadLocalEnv();

function parseArgs(argv) {
  const options = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) {
      continue;
    }

    const key = arg.slice(2);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for argument --${key}`);
    }

    options[key] = value;
    index += 1;
  }

  return options;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const name = (args.name || "Super Admin").trim();
  const email = (args.email || "superadmin@office-ledger.local").trim().toLowerCase();
  const password = args.password || "TempSuperadmin123!";
  const employeeId = (args["employee-id"] || "SUPERADMIN001").trim();
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("Missing MONGODB_URI. Add it to .env.local or export it before running this script.");
  }

  if (!name || !email || !password || !employeeId) {
    throw new Error("Name, email, password, and employee ID are required.");
  }

  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    const db = client.db();
    const users = db.collection("users");

    const conflictingUser = await users.findOne({
      employeeId,
      email: { $ne: email },
    });

    if (conflictingUser) {
      throw new Error(
        `Employee ID "${employeeId}" is already used by ${conflictingUser.email}. Choose a different --employee-id.`,
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const now = new Date();

    await users.updateOne(
      { email },
      {
        $set: {
          name,
          email,
          password: hashedPassword,
          employeeId,
          role: "superadmin",
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true },
    );

    console.log("Superadmin account is ready.");
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Employee ID: ${employeeId}`);
    console.log("Login role: superadmin");
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error("Failed to create superadmin:", error.message);
  process.exit(1);
});
