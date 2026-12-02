/**
 * Demo seed for Campus Services  ->  place at backend/scripts/seed.js
 *   npm run seed          load / refresh demo data (safe to run many times)
 *   npm run seed:reset    remove ONLY the demo people and their activity
 *
 * package.json (backend) scripts:
 *   "seed": "node scripts/seed.js",
 *   "seed:reset": "node scripts/seed.js --reset"
 *
 * Demo password for every account: Demo@1234  (change before real handover)
 *
 * NOT covered yet (models not shared): mess weekly menu, hostel fee payment status.
 * Hostel blocks, hostel settings, messes and fee structure are shared set-up data:
 * they are created only if missing and are never deleted by seed:reset.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { User } = require('../src/models/User');
const { Complaint } = require('../src/models/Complaint');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { MaintenanceWorker } = require('../src/models/MaintenanceWorker');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelSettings, DEFAULT_COMPLAINT_SLA, DEFAULT_OUTPASS_SETTINGS } = require('../src/models/HostelSettings');
const { Mess } = require('../src/models/Mess');
const { FeeStructure } = require('../src/models/FeeStructure');
const { Notice } = require('../src/models/Notice');
const { NoticeRead } = require('../src/models/NoticeRead');
const { NoticeAck } = require('../src/models/NoticeAck');
const { OutPass } = require('../src/models/OutPass');
const { AttendanceSession } = require('../src/models/AttendanceSession');
const { AttendanceRecord } = require('../src/models/AttendanceRecord');

const PASSWORD = 'Demo@1234';
const ACADEMIC_YEAR = process.env.CURRENT_ACADEMIC_YEAR || '2026-2027';
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const ago = (d, h = 0) => new Date(Date.now() - d * DAY - h * HOUR);
const fromNow = (d, h = 0) => new Date(Date.now() + d * DAY + h * HOUR);
const secret = () => crypto.randomBytes(20).toString('hex');
const istDate = (d) => new Date(d.getTime() + 5.5 * HOUR).toISOString().slice(0, 10);

const BLOCKS = [
    { name: 'Block-V', hostelType: 'girls' },
    { name: 'Block-A', hostelType: 'boys' },
    { name: 'Block-B', hostelType: 'boys' },
];

const MESSES = [
    { name: 'Girls Mess', hostelTypes: ['girls'], blocks: ['Block-V'] },
    { name: 'Boys Mess', hostelTypes: ['boys'], blocks: ['Block-A', 'Block-B'] },
];

const STAFF = [
    { key: 'admin', name: 'Dr. R. Senthilkumar', email: 'admin@college.edu', role: 'admin', phone: '9000000001' },
    { key: 'office', name: 'Mr. P. Gopalan', email: 'maintenance@college.edu', role: 'office', phone: '9000000002' },
    { key: 'wV', name: 'Mrs. K. Meenakshi', email: 'warden.v@college.edu', role: 'warden', phone: '9000000003', blocks: ['Block-V'] },
    { key: 'wA', name: 'Mr. S. Murugan', email: 'warden.a@college.edu', role: 'warden', phone: '9000000004', blocks: ['Block-A'] },
    { key: 'wB', name: 'Mr. T. Rajendran', email: 'warden.b@college.edu', role: 'warden', phone: '9000000005', blocks: ['Block-B'] },
    { key: 'mess', name: 'Mrs. V. Lakshmi', email: 'staff@college.edu', role: 'staff', phone: '9000000006', mess: 'Boys Mess' },
    { key: 'sec', name: 'Mr. D. Anbazhagan', email: 'security@college.edu', role: 'security', phone: '9000000007' },
];

const STUDENTS = [
    { name: 'DHANYA K', roll: '24CS001', email: 'student1@college.edu', block: 'Block-V', room: 'V-101', course: 'B.E. Computer Science', phone: '9791995197' },
    { name: 'Priya S', roll: '24CS002', email: 'student2@college.edu', block: 'Block-V', room: 'V-101', course: 'B.E. Computer Science', phone: '9000010002' },
    { name: 'Kavya R', roll: '24EC014', email: 'student3@college.edu', block: 'Block-V', room: 'V-102', course: 'B.E. Electronics', phone: '9000010003' },
    { name: 'Nandhini M', roll: '24IT021', email: 'student4@college.edu', block: 'Block-V', room: 'V-102', course: 'B.Tech Information Technology', phone: '9000010004' },
    { name: 'Harini P', roll: '24ME005', email: 'student5@college.edu', block: 'Block-V', room: 'V-201', course: 'B.E. Mechanical', phone: '9000010005' },
    { name: 'Arun Kumar', roll: '24CS030', email: 'student6@college.edu', block: 'Block-A', room: 'A-105', course: 'B.E. Computer Science', phone: '9000010006' },
    { name: 'Vignesh R', roll: '24EC022', email: 'student7@college.edu', block: 'Block-A', room: 'A-105', course: 'B.E. Electronics', phone: '9000010007' },
    { name: 'Karthik S', roll: '24EE011', email: 'student8@college.edu', block: 'Block-B', room: 'B-210', course: 'B.E. Electrical', phone: '9000010008' },
    { name: 'Surya M', roll: '24CE007', email: 'student9@college.edu', block: 'Block-B', room: 'B-210', course: 'B.E. Civil', phone: '9000010009' },
    { name: 'Mohan Raj', roll: '24IT033', email: 'student10@college.edu', block: 'Block-B', room: 'B-301', course: 'B.Tech Information Technology', phone: '9000010010' },
];

// Trades must be one of: mason, painter, electrician, carpenter, plumber, other
const WORKERS = [
    { key: 'elec1', trade: 'electrician', name: 'R. Ravichandran', phone: '9000020001', specialties: ['Fan', 'Wiring', 'Tube light'], rateNotes: 'Visit Rs.300, parts extra' },
    { key: 'elec2', trade: 'electrician', name: 'M. Sakthivel', phone: '9000020002', specialties: ['Geyser', 'Switch board', 'Inverter'] },
    { key: 'plumb', trade: 'plumber', name: 'N. Selvam', phone: '9000020003', specialties: ['Tap', 'Flush tank', 'Water leak'] },
    { key: 'carp', trade: 'carpenter', name: 'K. Palani', phone: '9000020004', specialties: ['Cot', 'Cupboard', 'Door lock'] },
    { key: 'mason', trade: 'mason', name: 'A. Karthik', phone: '9000020005', specialties: ['Wall crack', 'Tiles', 'Seepage'] },
    { key: 'paint', trade: 'painter', name: 'S. Arumugam', phone: '9000020006', specialties: ['Wall paint', 'Waterproof coat'] },
    { key: 'other', trade: 'other', name: 'S. Arunachalam', phone: '9000020007', specialties: ['Wi-Fi', 'Network point'] },
    { key: 'clean', trade: 'other', name: 'Mrs. D. Pushpa', phone: '9000020008', specialties: ['Housekeeping', 'Washroom cleaning'] },
];

// st: open | assigned | in_progress | resolved | closed | reopened   (age in days)
const COMPLAINTS = [
    { s: 0, cat: 'Electrical', pri: 'high', t: 'Ceiling fan not working', d: 'Fan in room stopped suddenly and makes a humming sound.', st: 'in_progress', w: 'elec1', age: 0 },
    { s: 1, cat: 'Plumbing', pri: 'medium', t: 'Bathroom tap leaking', d: 'Tap in attached bathroom drips all night.', st: 'assigned', w: 'plumb', age: 2 },
    { s: 2, cat: 'Carpentry', pri: 'low', t: 'Cupboard door hinge broken', d: 'Left door of cupboard is hanging loose.', st: 'closed', w: 'carp', age: 9, stars: 5, c: 'Fixed the same day. Thank you!' },
    { s: 3, cat: 'Cleaning', pri: 'medium', t: 'Washroom not cleaned', d: 'Second floor washroom has not been cleaned for 2 days.', st: 'resolved', w: 'clean', age: 3 },
    { s: 4, cat: 'Masonry', pri: 'high', t: 'Water seepage on wall', d: 'Wall near window is damp after rain.', st: 'assigned', w: 'mason', age: 5, escalate: true },
    { s: 5, cat: 'Electrical', pri: 'urgent', t: 'Switch board sparking', d: 'Switch board near the bed sparks when plugging in a charger.', st: 'in_progress', w: 'elec1', age: 0 },
    { s: 6, cat: 'Other', pri: 'medium', t: 'Wi-Fi not reaching room', d: 'No signal in room A-105 since Monday.', st: 'closed', w: 'other', age: 12, stars: 4, c: 'Working now, speed is fine.' },
    { s: 7, cat: 'Painting', pri: 'low', t: 'Wall paint peeling', d: 'Paint peeling near the door.', st: 'open', age: 0 },
    { s: 8, cat: 'Plumbing', pri: 'high', t: 'Flush tank not filling', d: 'Flush tank does not fill, water pressure very low.', st: 'reopened', w: 'plumb', age: 7, stars: 2, c: 'Problem came back after two days.' },
    { s: 9, cat: 'Electrical', pri: 'medium', t: 'Tube light flickering', d: 'Tube light flickers continuously.', st: 'closed', w: 'elec2', age: 14, stars: 5, c: '' },
    { s: 0, cat: 'Carpentry', pri: 'low', t: 'Study table drawer stuck', d: 'Drawer does not open fully.', st: 'closed', w: 'carp', age: 20, stars: 4, c: 'Good work.' },
    { s: 1, cat: 'Cleaning', pri: 'low', t: 'Corridor needs sweeping', d: 'Corridor outside the room is dusty.', st: 'open', age: 0 },
];

// poster: staff key ; blocks: block names (empty = all) ; hostelTypes: [] = all
const NOTICES = [
    {
        title: 'Mess timing change this week', titleTa: 'இந்த வாரம் மெஸ் நேர மாற்றம்', type: 'mess', priority: 'normal', poster: 'mess',
        body: 'Dinner will be served from 7:30 PM to 9:00 PM from Monday to Friday this week due to kitchen maintenance.',
        bodyTa: 'சமையலறை பராமரிப்பு காரணமாக இந்த வாரம் திங்கள் முதல் வெள்ளி வரை இரவு உணவு இரவு 7:30 முதல் 9:00 மணி வரை வழங்கப்படும்.',
        read: 6,
    },
    {
        title: 'Pongal holidays announcement', titleTa: 'பொங்கல் விடுமுறை அறிவிப்பு', type: 'holiday', priority: 'important', poster: 'admin', pinned: true,
        body: 'Hostels will remain open during Pongal holidays. Students going home must apply for an out pass at least one day in advance.',
        bodyTa: 'பொங்கல் விடுமுறையின் போது விடுதிகள் திறந்திருக்கும். வீட்டிற்குச் செல்லும் மாணவர்கள் குறைந்தது ஒரு நாள் முன்பே வெளியேறும் அனுமதிக்கு (out pass) விண்ணப்பிக்க வேண்டும்.',
        startsOn: new Date('2027-01-13T00:00:00+05:30'), endsOn: new Date('2027-01-17T23:59:00+05:30'), read: 8,
    },
    {
        title: 'Water supply interruption - Block-A and Block-B', titleTa: 'தண்ணீர் விநியோகத் தடை - பிளாக்-A மற்றும் பிளாக்-B', type: 'urgent', priority: 'urgent', poster: 'wA', pinned: true,
        ack: true, blocks: ['Block-A', 'Block-B'], hostelTypes: ['boys'], expiresInDays: 3,
        body: 'Water supply will be cut tomorrow from 10 AM to 4 PM for tank cleaning. Please store water in advance.',
        bodyTa: 'தொட்டி சுத்தம் செய்வதற்காக நாளை காலை 10 மணி முதல் மாலை 4 மணி வரை தண்ணீர் விநியோகம் இருக்காது. முன்கூட்டியே தண்ணீர் சேமித்து வைக்கவும்.',
        read: 4, acked: 3,
    },
    {
        title: 'Hostel Day celebration', titleTa: 'விடுதி தின கொண்டாட்டம்', type: 'event', priority: 'normal', poster: 'admin',
        body: 'Hostel Day will be celebrated with cultural programmes and a special dinner. Register your name with your block warden.',
        bodyTa: 'விடுதி தினம் கலை நிகழ்ச்சிகள் மற்றும் சிறப்பு இரவு உணவுடன் கொண்டாடப்படும். உங்கள் பிளாக் வார்டனிடம் பெயரைப் பதிவு செய்யவும்.',
        startsOn: fromNow(10), endsOn: fromNow(10, 6), read: 3,
    },
    {
        title: 'Out pass rules reminder', titleTa: 'வெளியேறும் அனுமதி விதிகள் நினைவூட்டல்', type: 'general', priority: 'important', poster: 'admin', ack: true,
        body: 'Return before the approved time. Late returns are recorded and informed to the warden. Always show your out pass code at the gate.',
        bodyTa: 'அனுமதிக்கப்பட்ட நேரத்திற்குள் திரும்பவும். தாமதமாக வந்தால் பதிவு செய்யப்பட்டு வார்டனுக்குத் தெரிவிக்கப்படும். கேட்டில் எப்போதும் உங்கள் out pass குறியீட்டைக் காட்டவும்.',
        read: 7, acked: 5,
    },
    {
        title: 'Girls hostel gate closing time', titleTa: 'மகளிர் விடுதி கேட் மூடும் நேரம்', type: 'general', priority: 'normal', poster: 'wV',
        blocks: ['Block-V'], hostelTypes: ['girls'],
        body: 'The main gate of Block-V closes at 7:30 PM. Please inform the warden in advance if you will be late.',
        bodyTa: 'பிளாக்-V முதன்மை கேட் மாலை 7:30 மணிக்கு மூடப்படும். தாமதமாகும் என்றால் முன்கூட்டியே வார்டனுக்குத் தெரிவிக்கவும்.',
        read: 5,
    },
];

function connectUri() {
    const uri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL;
    if (!uri) throw new Error('Set MONGODB_URI (or MONGO_URI) in backend/.env');
    return uri;
}

async function ensureBlock(b) {
    return (await HostelBlock.findOne({ name: b.name })) || HostelBlock.create(b);
}

async function ensureSettings() {
    for (const type of ['boys', 'girls']) {
        if (await HostelSettings.findOne({ hostelType: type })) continue;
        const op = DEFAULT_OUTPASS_SETTINGS[type];
        await HostelSettings.create({ hostelType: type, outPass: { ...op, reasonCategories: [...op.reasonCategories] } });
    }
}

async function ensureMess(m, blocks) {
    let doc = await Mess.findOne({ name: m.name });
    if (!doc) doc = await Mess.create({ name: m.name, hostelTypes: m.hostelTypes, blockIds: m.blocks.map((n) => blocks[n]._id) });
    return doc;
}

async function ensureFees() {
    // Sample amounts only - replace with the college's real fee structure.
    const rows = [
        { level: 'UG', hostelFee: 48000, breakageDeposit: 5000 },
        { level: 'PG', hostelFee: 52000, breakageDeposit: 5000 },
    ];
    for (const r of rows) {
        const exists = await FeeStructure.findOne({ academicYear: ACADEMIC_YEAR, level: r.level, roomType: 'standard' });
        if (!exists) await FeeStructure.create({ academicYear: ACADEMIC_YEAR, roomType: 'standard', notes: 'Sample demo amount', ...r });
    }
}

async function upsertUser(data, hash) {
    if (data.rollNumber) {
        await User.collection.updateMany(
            { rollNumber: data.rollNumber, email: { $ne: data.email }, deletedAt: null },
            { $set: { rollNumber: '', allocationId: null, allocationStatus: 'pending' } }
        );
    }
    let u = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!u) u = new User({ email: data.email, passwordHash: hash });
    Object.assign(u, data, { passwordHash: hash, emailVerified: true, isActive: true });
    await u.save();
    return u;
}

async function purgeActivity(userIds) {
    const titles = NOTICES.map((n) => n.title);
    const found = await Notice.collection.find({ title: { $in: titles } }, { projection: { _id: 1 } }).toArray();
    const nIds = found.map((n) => n._id);
    await NoticeRead.collection.deleteMany({ noticeId: { $in: nIds } });
    await NoticeAck.collection.deleteMany({ noticeId: { $in: nIds } });
    await Notice.collection.deleteMany({ _id: { $in: nIds } });
    await Complaint.collection.deleteMany({ studentId: { $in: userIds } });
    await OutPass.collection.deleteMany({ studentId: { $in: userIds } });
    await AttendanceRecord.collection.deleteMany({ studentId: { $in: userIds } });
    await AttendanceSession.collection.deleteMany({ createdBy: { $in: userIds } });
}

async function seed() {
    const hash = await bcrypt.hash(PASSWORD, 10);

    const blocks = {};
    for (const b of BLOCKS) blocks[b.name] = await ensureBlock(b);
    await ensureSettings();
    const messes = {};
    for (const m of MESSES) messes[m.name] = await ensureMess(m, blocks);
    await ensureFees();

    // Staff / office / wardens / security
    const staff = {};
    for (const s of STAFF) {
        const names = s.blocks || [];
        staff[s.key] = await upsertUser(
            {
                name: s.name, email: s.email, role: s.role, phone: s.phone,
                hostelBlocks: names, hostelBlock: names[0] || '', blockId: names[0] ? blocks[names[0]]._id : null,
                messId: s.mess ? messes[s.mess]._id : null,
                canPostNotices: ['admin', 'warden', 'office'].includes(s.role) || s.key === 'mess',
                allocationStatus: 'legacy',
            },
            hash
        );
    }

    for (const key of ['wV', 'wA', 'wB']) {
        const blockIds = STAFF.find((x) => x.key === key).blocks.map((n) => blocks[n]._id);
        await WardenAssignment.collection.deleteMany({ wardenId: staff[key]._id });
        await WardenAssignment.create({ wardenId: staff[key]._id, blockIds, levels: ['UG', 'PG'], role: 'primary' });
    }

    // Students + allocations
    const students = [];
    for (let i = 0; i < STUDENTS.length; i++) {
        const s = STUDENTS[i];
        const block = blocks[s.block];
        const messName = block.hostelType === 'girls' ? 'Girls Mess' : 'Boys Mess';
        const user = await upsertUser(
            {
                name: s.name, email: s.email, role: 'student', phone: s.phone, rollNumber: s.roll,
                blockId: block._id, hostelBlock: s.block, hostelType: block.hostelType,
                level: 'UG', roomNumber: s.room, roomType: 'standard', allocationStatus: 'linked',
                messId: messes[messName]._id, dietPreference: i % 3 === 0 ? 'veg' : 'non_veg',
            },
            hash
        );
        let alloc = await HostelAllocation.findOne({ rollNumber: s.roll, academicYear: ACADEMIC_YEAR });
        if (!alloc) alloc = new HostelAllocation({ rollNumber: s.roll, academicYear: ACADEMIC_YEAR });
        Object.assign(alloc, {
            name: s.name, level: 'UG', course: s.course, hostelType: block.hostelType,
            blockId: block._id, roomNumber: s.room, roomType: 'standard', active: true, userId: user._id,
        });
        await alloc.save();
        user.allocationId = alloc._id;
        await user.save();
        students.push(user);
    }

    // Workers
    const workers = {};
    for (const w of WORKERS) {
        let doc = await MaintenanceWorker.findOne({ phone: w.phone });
        if (!doc) doc = new MaintenanceWorker({ phone: w.phone });
        Object.assign(doc, {
            trade: w.trade, name: w.name, specialties: w.specialties || [], rateNotes: w.rateNotes || '',
            availability: 'available', consentGiven: true, consentRecordedBy: staff.office._id,
            isVerified: true, verifiedBy: staff.office._id, verifiedAt: ago(30),
        });
        await doc.save();
        workers[w.key] = doc;
    }

    // Clear old demo activity, then recreate it
    const allIds = [...Object.values(staff), ...students].map((u) => u._id);
    await purgeActivity(allIds);
    const wardenOf = { 'Block-V': staff.wV, 'Block-A': staff.wA, 'Block-B': staff.wB };

    // ---- Complaints (SLA taken from HostelSettings defaults per priority)
    const stats = {};
    for (const c of COMPLAINTS) {
        const stu = students[c.s];
        const warden = wardenOf[stu.hostelBlock];
        const created = ago(c.age, 2);
        const worker = c.w ? workers[c.w] : null;
        const sla = DEFAULT_COMPLAINT_SLA[c.pri];
        const order = ['open', 'assigned', 'in_progress', 'resolved', 'closed'];
        const reached = c.st === 'reopened' ? 4 : order.indexOf(c.st);
        const at = (h) => new Date(created.getTime() + h * HOUR);

        const history = [{ status: 'open', updatedBy: stu._id, note: 'Complaint raised', timestamp: created }];
        if (reached >= 1) history.push({ status: 'assigned', updatedBy: warden._id, note: `Assigned to ${worker.name}`, timestamp: at(1) });
        if (reached >= 2) history.push({ status: 'in_progress', updatedBy: warden._id, note: 'Work started', timestamp: at(6) });
        if (reached >= 3) history.push({ status: 'resolved', updatedBy: warden._id, note: 'Work completed', timestamp: at(20) });
        if (reached >= 4) history.push({ status: 'closed', updatedBy: stu._id, note: 'Confirmed by student', timestamp: at(24) });
        if (c.st === 'reopened') history.push({ status: 'reopened', updatedBy: stu._id, note: 'Issue came back', timestamp: ago(Math.max(c.age - 3, 0)) });

        const done = reached >= 3 && c.st !== 'reopened';
        await Complaint.create({
            studentId: stu._id, title: c.t, category: c.cat, description: c.d, priority: c.pri,
            hostelBlock: stu.hostelBlock, blockId: stu.blockId, hostelType: stu.hostelType, level: stu.level,
            roomNumber: stu.roomNumber, status: c.st,
            assignedWorkerId: worker ? worker._id : null, assignedBy: worker ? warden._id : null,
            statusHistory: history,
            rating: c.stars ? { stars: c.stars, comment: c.c || '', ratedAt: at(25) } : null,
            resolvedAt: done ? at(20) : null,
            reopenCount: c.st === 'reopened' ? 1 : 0,
            workerJobCounted: done,
            ackDueAt: new Date(created.getTime() + sla.ackMinutes * 60000),
            resolveDueAt: new Date(created.getTime() + sla.resolveHours * HOUR),
            acknowledgedAt: reached >= 1 ? at(1) : null,
            acknowledgedBy: reached >= 1 ? warden._id : null,
            currentOwnerId: warden._id,
            escalationLevel: c.escalate ? 1 : 0,
            escalatedAt: c.escalate ? ago(c.age - 2) : null,
            studentConfirmedAt: c.st === 'closed' ? at(24) : null,
            createdAt: created,
        });
        if (worker && done) {
            const s = (stats[c.w] ||= { jobs: 0, sum: 0, n: 0 });
            s.jobs += 1;
            if (c.stars) { s.sum += c.stars; s.n += 1; }
        }
    }
    for (const [key, s] of Object.entries(stats)) {
        await MaintenanceWorker.updateOne(
            { _id: workers[key]._id },
            { completedJobsCount: s.jobs, ratingCount: s.n, averageRating: s.n ? Math.round((s.sum / s.n) * 10) / 10 : 0 }
        );
    }

    // ---- Out passes
    const mkPass = (idx, p) => {
        const stu = students[idx];
        const warden = wardenOf[stu.hostelBlock];
        const approved = ['approved', 'active', 'returned', 'late_return'].includes(p.status);
        return {
            studentId: stu._id, rollNumber: stu.rollNumber, hostelType: stu.hostelType, blockId: stu.blockId,
            hostelBlock: stu.hostelBlock, level: stu.level, roomNumber: stu.roomNumber,
            reasonCategory: p.reason, reasonNote: p.note || '', status: p.status, createdBy: stu._id,
            approvedBy: approved ? warden._id : null, approvedAt: approved ? new Date(p.from.getTime() - 2 * HOUR) : null,
            rejectionReason: p.rejection || '', totpSecret: secret(),
            segments: [{
                from: p.from, to: p.to, kind: 'original',
                status: p.status === 'requested' ? 'requested' : p.status === 'rejected' ? 'rejected' : 'approved',
                decidedBy: p.status === 'requested' ? null : warden._id,
                decidedAt: p.status === 'requested' ? null : new Date(p.from.getTime() - 2 * HOUR), note: '',
            }],
            movements: (p.moves || []).map((m) => ({ ...m, recordedBy: staff.sec._id, method: 'code' })),
            currentApproverId: p.status === 'requested' ? warden._id : null,
            createdAt: new Date(p.from.getTime() - 5 * HOUR),
        };
    };
    const passes = [
        mkPass(0, { status: 'requested', reason: 'Medical', note: 'Dentist appointment', from: fromNow(1, 2), to: fromNow(1, 7) }),
        mkPass(1, { status: 'approved', reason: 'Home Visit', note: 'Weekend at home', from: fromNow(1, 0), to: fromNow(1, 8) }),
        mkPass(2, {
            status: 'returned', reason: 'Personal Errand', from: ago(1, 8), to: ago(1, 3),
            moves: [{ type: 'OUT', at: ago(1, 8) }, { type: 'IN', at: ago(1, 3.5) }]
        }),
        mkPass(5, { status: 'rejected', reason: 'Other', note: 'Going out with friends', rejection: 'Exam week. Please apply after exams.', from: fromNow(0, 4), to: fromNow(0, 9) }),
        mkPass(7, {
            status: 'active', reason: 'Academic / Exam', note: 'Certificate verification', from: ago(0, 3), to: fromNow(0, 5),
            moves: [{ type: 'OUT', at: ago(0, 2.5) }]
        }),
        mkPass(8, {
            status: 'late_return', reason: 'Family Event', from: ago(2, 10), to: ago(2, 2),
            moves: [{ type: 'OUT', at: ago(2, 10) }, { type: 'IN', at: ago(2, 1.25), lateByMinutes: 45, note: 'Bus delay' }]
        }),
    ];
    for (const p of passes) await OutPass.create(p);

    // ---- Attendance (closed sessions for the last 5 nights, 9 PM IST window)
    for (const blockName of Object.keys(blocks)) {
        const block = blocks[blockName];
        const warden = wardenOf[blockName];
        const group = students.filter((s) => s.hostelBlock === blockName);
        for (let day = 5; day >= 1; day--) {
            const date = istDate(ago(day));
            const windowStart = new Date(`${date}T15:30:00Z`); // 21:00 IST
            const windowEnd = new Date(`${date}T16:30:00Z`);
            const session = await AttendanceSession.create({
                hostelType: block.hostelType, blockId: block._id, level: '', coveredLevels: ['UG', 'PG'],
                date, windowStart, windowEnd, createdBy: warden._id, codeSecret: secret(),
                status: 'closed', closedAt: windowEnd,
            });
            for (let i = 0; i < group.length; i++) {
                const stu = group[i];
                let status = 'present';
                if (stu.rollNumber === '24EC014' && day === 1) status = 'on_outpass';
                else if (stu.rollNumber === '24IT033' && day === 2) status = 'absent';
                else if (stu.rollNumber === '24CS030' && day === 3) status = 'absent';
                const present = status === 'present';
                const markedAt = new Date(windowStart.getTime() + (3 + i * 4) * 60000);
                await AttendanceRecord.create({
                    sessionId: session._id, studentId: stu._id, rollNumber: stu.rollNumber, blockId: block._id,
                    level: 'UG', status, markedAt: present ? markedAt : null, method: present ? 'code' : 'system',
                    locationProof: present ? { insideGeofence: true, distanceMeters: 30 + i * 7, accuracyMeters: 15, markedAt, method: 'code' } : null,
                });
            }
        }
    }

    // ---- Notices (+ some reads / acknowledgements)
    for (const n of NOTICES) {
        const blockIds = (n.blocks || []).map((b) => blocks[b]._id);
        const notice = await Notice.create({
            title: n.title, body: n.body, titleTa: n.titleTa, bodyTa: n.bodyTa, type: n.type, priority: n.priority,
            pinned: !!n.pinned, requiresAcknowledgement: !!n.ack,
            audience: { roles: ['student'], hostelTypes: n.hostelTypes || [], blockIds, levels: [] },
            startsOn: n.startsOn || null, endsOn: n.endsOn || null,
            publishAt: ago(1), expiresAt: n.expiresInDays ? fromNow(n.expiresInDays) : null,
            postedBy: staff[n.poster]._id,
        });
        const audience = students.filter((s) => !blockIds.length || blockIds.some((b) => b.equals(s.blockId)));
        for (const s of audience.slice(0, n.read || 0)) await NoticeRead.create({ noticeId: notice._id, userId: s._id });
        for (const s of audience.slice(0, n.acked || 0)) await NoticeAck.create({ noticeId: notice._id, userId: s._id });
    }

    console.log('Seed done:');
    console.log(`  ${STAFF.length} staff, ${STUDENTS.length} students (all with allocation), ${WORKERS.length} workers`);
    console.log(`  ${COMPLAINTS.length} complaints, ${passes.length} out passes, ${NOTICES.length} notices, 15 attendance sessions`);
    console.log(`Login with any seeded email, password: ${PASSWORD}`);
}

async function reset() {
    const emails = [...STAFF, ...STUDENTS].map((x) => x.email);
    const users = await User.collection.find({ email: { $in: emails } }, { projection: { _id: 1 } }).toArray();
    const ids = users.map((u) => u._id);
    await purgeActivity(ids);
    await HostelAllocation.collection.deleteMany({ rollNumber: { $in: STUDENTS.map((s) => s.roll) }, academicYear: ACADEMIC_YEAR });
    await WardenAssignment.collection.deleteMany({ wardenId: { $in: ids } });
    await MaintenanceWorker.collection.deleteMany({ phone: { $in: WORKERS.map((w) => w.phone) } });
    await User.collection.deleteMany({ _id: { $in: ids } });
    console.log('Demo people and their activity removed. Blocks, settings, messes and fee structure were left untouched.');
}

(async () => {
    if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
        console.error('Refusing to run in production. Use --force if you really mean it.');
        process.exit(1);
    }
    try {
        await mongoose.connect(connectUri());
        if (process.argv.includes('--reset')) await reset();
        else await seed();
    } catch (e) {
        console.error('Seed failed:', e.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
})();
