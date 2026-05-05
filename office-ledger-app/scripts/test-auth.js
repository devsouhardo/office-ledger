/* eslint-disable @typescript-eslint/no-require-imports */
const { loadLocalEnv } = require("./load-env.cjs");
const { MongoClient } = require("mongodb");
const bcrypt = require("bcryptjs");

loadLocalEnv();

const URI = process.env.MONGODB_URI;

if (!URI) {
  throw new Error("Missing MONGODB_URI. Add it to .env.local or export it before running this script.");
}

async function testAuth() {
  const client = new MongoClient(URI);

  try {
    await client.connect();
    const db = client.db();

    console.log("Checking database...\n");
    
    // List collections
    const collections = await db.listCollections().toArray();
    console.log('Collections in database:', collections.map(c => c.name).join(', '));
    
    const userCount = await db.collection('users').countDocuments({});
    console.log(`Users collection count: ${userCount}`);
    
    if (userCount > 0) {
      const allUsers = await db.collection('users').find({}).toArray();
      console.log('\nUsers in database:');
      allUsers.forEach(user => {
        console.log(`  - ${user.email} (${user.role})`);
      });
    }

    console.log("\nTesting authentication...\n");

    const testAccounts = [
      { email: 'alice@company.com', role: 'superadmin' },
      { email: 'bob@company.com', role: 'manager' },
      { email: 'carol@company.com', role: 'employee' },
      { email: 'david@company.com', role: 'employee' }
    ];

    for (const account of testAccounts) {
      const user = await db.collection('users').findOne({ email: account.email });
      
      if (!user) {
        console.log(`❌ ${account.email}: User not found in database`);
        continue;
      }

      const passwordMatch = await bcrypt.compare('password123', user.password);
      
      if (passwordMatch) {
        console.log(`✅ ${account.email}: Authentication successful`);
        console.log(`   Role: ${user.role}, Organization: ${user.organizationId}, Location: ${user.locationId}`);
      } else {
        console.log(`❌ ${account.email}: Password mismatch`);
      }
    }

    console.log('\n✅ Authentication test complete!');
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await client.close();
  }
}

testAuth();
