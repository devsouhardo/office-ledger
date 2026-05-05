/* eslint-disable @typescript-eslint/no-require-imports */
const { loadLocalEnv } = require("./load-env.cjs");
const { MongoClient, ObjectId } = require("mongodb");
const bcrypt = require("bcryptjs");

loadLocalEnv();

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Missing MONGODB_URI. Add it to .env.local or export it before running this script.");
}

async function seedDatabase() {
  const client = new MongoClient(MONGODB_URI);
  
  try {
    await client.connect();
    console.log('Connected to MongoDB');
    
    const db = client.db();
    
    // Clear existing collections
    const collections = ['users', 'attendance', 'complaints', 'locations', 'meetings', 'notices', 'organizations', 'tasks'];
    for (const collection of collections) {
      await db.collection(collection).deleteMany({});
    }
    console.log('✅ Cleared existing collections');
    
    // Hash password for all test accounts
    const hashedPassword = await bcrypt.hash('password123', 10);
    console.log('✅ Password hashed for test accounts');
    
    // Create ObjectIds for references
    const orgId = new ObjectId();
    const locId = new ObjectId();
    
    // Create Organization
    const org = {
      _id: orgId,
      name: 'Tech Corp',
      createdAt: new Date()
    };
    await db.collection('organizations').insertOne(org);
    console.log('✅ Created organization');
    
    // Create Location
    const location = {
      _id: locId,
      organizationId: orgId,
      name: 'New York Office',
      address: '123 Broadway, NYC',
      capacity: 50,
      timezone: 'America/New_York',
      officeStartTime: '09:00',
      officeEndTime: '17:00',
      createdAt: new Date()
    };
    await db.collection('locations').insertOne(location);
    console.log('✅ Created location');
    
    // Create Users
    const users = [
      {
        _id: new ObjectId(),
        employeeId: 'EMP001',
        name: 'Alice Johnson',
        email: 'alice@company.com',
        password: hashedPassword,
        role: 'superadmin',
        locationId: locId,
        organizationId: orgId,
        createdAt: new Date()
      },
      {
        _id: new ObjectId(),
        employeeId: 'EMP002',
        name: 'Bob Smith',
        email: 'bob@company.com',
        password: hashedPassword,
        role: 'manager',
        locationId: locId,
        organizationId: orgId,
        createdAt: new Date()
      },
      {
        _id: new ObjectId(),
        employeeId: 'EMP003',
        name: 'Carol White',
        email: 'carol@company.com',
        password: hashedPassword,
        role: 'employee',
        locationId: locId,
        organizationId: orgId,
        createdAt: new Date()
      },
      {
        _id: new ObjectId(),
        employeeId: 'EMP004',
        name: 'David Brown',
        email: 'david@company.com',
        password: hashedPassword,
        role: 'employee',
        locationId: locId,
        organizationId: orgId,
        createdAt: new Date()
      }
    ];
    await db.collection('users').insertMany(users);
    console.log('✅ Created 4 users');
    
    // Create Notices
    const notices = [
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Office Closure',
        description: 'The office will be closed on December 25th',
        createdBy: users[0]._id,
        createdByName: 'Alice Johnson',
        createdAt: new Date()
      },
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'New Parking Policy',
        description: 'Free parking is now available in Lot B',
        createdBy: users[0]._id,
        createdByName: 'Alice Johnson',
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
      }
    ];
    await db.collection('notices').insertMany(notices);
    console.log('✅ Created 2 notices');
    
    // Create Tasks
    const tasks = [
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Fix attendance export',
        description: 'Export attendance data for monthly reports',
        status: 'todo',
        priority: 'high',
        deadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        assignedTo: users[2]._id,
        assignedToName: 'Carol White',
        assignedBy: users[1]._id,
        assignedByName: 'Bob Smith',
        createdAt: new Date()
      },
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Update meeting rooms',
        description: 'Update the list of available meeting rooms',
        status: 'in_progress',
        priority: 'medium',
        deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        assignedTo: users[3]._id,
        assignedToName: 'David Brown',
        assignedBy: users[1]._id,
        assignedByName: 'Bob Smith',
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000)
      },
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Review complaints',
        description: 'Review and respond to recent complaints',
        status: 'backlog',
        priority: 'medium',
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        assignedTo: users[1]._id,
        assignedToName: 'Bob Smith',
        assignedBy: users[0]._id,
        assignedByName: 'Alice Johnson',
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      }
    ];
    await db.collection('tasks').insertMany(tasks);
    console.log('✅ Created 3 tasks');
    
    // Create Attendance Records
    const attendance = [
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        userId: users[2]._id,
        userName: 'Carol White',
        date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        checkInTime: '09:15',
        checkOutTime: '17:30',
        status: 'present',
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000)
      },
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        userId: users[3]._id,
        userName: 'David Brown',
        date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        checkInTime: '09:45',
        checkOutTime: '18:00',
        status: 'present',
        createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000)
      }
    ];
    await db.collection('attendance').insertMany(attendance);
    console.log('✅ Created 2 attendance records');
    
    // Create Meetings
    const meetings = [
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Team Standup',
        description: 'Daily team sync',
        organizerId: users[1]._id,
        organizerName: 'Bob Smith',
        startTime: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString(),
        endTime: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000 + 30 * 60 * 1000).toISOString(),
        attendees: [users[1]._id, users[2]._id, users[3]._id],
        createdAt: new Date()
      }
    ];
    await db.collection('meetings').insertMany(meetings);
    console.log('✅ Created 1 meeting');
    
    // Create Complaints
    const complaints = [
      {
        _id: new ObjectId(),
        organizationId: orgId,
        locationId: locId,
        title: 'Broken coffee machine',
        description: 'Coffee machine in break room is not working',
        status: 'open',
        priority: 'low',
        filedBy: users[2]._id,
        filedByName: 'Carol White',
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
      }
    ];
    await db.collection('complaints').insertMany(complaints);
    console.log('✅ Created 1 complaint');
    
    console.log('\n📊 Summary:');
    console.log(`Users: ${await db.collection('users').countDocuments({})}`);
    console.log(`Tasks: ${await db.collection('tasks').countDocuments({})}`);
    console.log(`Notices: ${await db.collection('notices').countDocuments({})}`);
    console.log(`Meetings: ${await db.collection('meetings').countDocuments({})}`);
    console.log(`Attendance: ${await db.collection('attendance').countDocuments({})}`);
    console.log(`Complaints: ${await db.collection('complaints').countDocuments({})}`);
    console.log(`Locations: ${await db.collection('locations').countDocuments({})}`);
    console.log(`Organizations: ${await db.collection('organizations').countDocuments({})}`);
    
    console.log('\n🔐 Test Credentials:');
    console.log('All accounts use password: password123');
    console.log('\nAccounts:');
    console.log('  • alice@company.com (superadmin)');
    console.log('  • bob@company.com (manager)');
    console.log('  • carol@company.com (employee)');
    console.log('  • david@company.com (employee)');
    console.log('\n✅ Database seeded successfully!');
    
  } catch (error) {
    console.error('❌ Error seeding database:', error.message);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedDatabase();
