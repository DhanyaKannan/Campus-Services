const ApiError = require('../utils/ApiError');
const { User } = require('../models/User');
const { FreelancerProfile } = require('../models/FreelancerProfile');
const { ContactRequest } = require('../models/ContactRequest');
const { recordAuditLog, getClientIp } = require('../utils/audit');
const { sendResponse, parsePagination, buildPaginationMeta, asyncHandler } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');
const { createNotification } = require('../services/notificationService');

function serializeFreelancer(doc, viewer) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const ownerId = obj.studentId?._id || obj.studentId;
  const isOwner = viewer && String(ownerId) === String(viewer._id);
  const canSeePhone = viewer && (viewer.role === 'admin' || isOwner || obj.showPhone === true);

  if (obj.studentId && typeof obj.studentId === 'object') {
    const rawPhone = obj.studentId.phone || '';
    if (!canSeePhone) {
      delete obj.studentId.phone;
      obj.phone = null;
    } else {
      obj.phone = rawPhone;
    }
  } else {
    obj.phone = null;
  }

  return obj;
}

const listFreelancers = asyncHandler(async (req, res) => {
  const { search, category, available, verified, includeSuspended } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};
  if (!(req.user.role === 'admin' && includeSuspended === true)) {
    filter.isSuspended = false;
  }
  if (category) filter.category = category;
  if (available !== undefined) filter.isAvailable = available;
  if (verified !== undefined) filter.isVerified = verified;

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const matchingStudents = await User.find({ name: regex, role: 'student' }).select('_id');
    const matchingIds = matchingStudents.map((u) => u._id);

    filter.$or = [
      { headline: regex },
      { skills: regex },
      { rateNotes: regex },
      ...(matchingIds.length ? [{ studentId: { $in: matchingIds } }] : []),
    ];
  }

  const [rows, total] = await Promise.all([
    FreelancerProfile.find(filter)
      .populate('studentId', 'name email hostelBlock phone')
      .sort({ isVerified: -1, isAvailable: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    FreelancerProfile.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { freelancers: rows.map((f) => serializeFreelancer(f, req.user)) },
    message: 'Student freelancers fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findOne({ studentId: req.user._id }).populate(
    'studentId',
    'name email hostelBlock phone'
  );

  return sendResponse(res, {
    data: { profile: profile ? serializeFreelancer(profile, req.user) : null },
    message: 'My freelancer profile fetched',
  });
});

const upsertMyProfile = asyncHandler(async (req, res) => {
  let profile = await FreelancerProfile.findOne({ studentId: req.user._id });
  if (profile) {
    Object.assign(profile, req.body);
    await profile.save();
  } else {
    profile = await FreelancerProfile.create({
      studentId: req.user._id,
      ...req.body,
    });
  }

  const populated = await FreelancerProfile.findById(profile._id).populate(
    'studentId',
    'name email hostelBlock phone'
  );

  return sendResponse(res, {
    data: { profile: serializeFreelancer(populated, req.user) },
    message: 'Freelancer profile saved',
  });
});

const getFreelancer = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findById(req.params.id).populate(
    'studentId',
    'name email hostelBlock phone'
  );

  if (!profile) {
    throw new ApiError(404, 'Freelancer profile not found');
  }

  if (
    profile.isSuspended &&
    req.user.role !== 'admin' &&
    String(profile.studentId?._id || profile.studentId) !== String(req.user._id)
  ) {
    throw new ApiError(404, 'Freelancer profile not found');
  }

  return sendResponse(res, {
    data: { freelancer: serializeFreelancer(profile, req.user) },
    message: 'Freelancer profile fetched',
  });
});

const sendContactRequest = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findById(req.params.id).populate(
    'studentId',
    'name email phone'
  );

  if (!profile || profile.isSuspended) {
    throw new ApiError(404, 'Freelancer profile not available');
  }

  if (String(profile.studentId?._id || profile.studentId) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot send a contact request to yourself');
  }

  const contactRequest = await ContactRequest.create({
    fromUser: req.user._id,
    toFreelancer: profile._id,
    message: req.body.message,
  });

  const populated = await ContactRequest.findById(contactRequest._id)
    .populate('fromUser', 'name email role')
    .populate({
      path: 'toFreelancer',
      select: 'headline category showPhone studentId',
      populate: { path: 'studentId', select: 'name email phone' },
    });

  const respObj = populated.toObject();
  if (respObj.toFreelancer) {
    respObj.toFreelancer = serializeFreelancer(respObj.toFreelancer, req.user);
  }

  await createNotification({
    userId: profile.studentId,
    type: 'freelancer',
    title: 'New freelancer contact request',
    message: `${req.user.name} sent a contact request for "${profile.headline}".`,
    link: '/freelancers/me',
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { contactRequest: respObj },
    message: 'Contact request sent',
  });
});

const listIncomingRequests = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findOne({ studentId: req.user._id });
  if (!profile) {
    return sendResponse(res, {
      data: { requests: [] },
      message: 'Incoming requests fetched',
    });
  }

  const requests = await ContactRequest.find({ toFreelancer: profile._id })
    .populate('fromUser', 'name email role hostelBlock')
    .sort({ createdAt: -1 });

  return sendResponse(res, {
    data: { requests },
    message: 'Incoming requests fetched',
  });
});

const listSentRequests = asyncHandler(async (req, res) => {
  const requests = await ContactRequest.find({ fromUser: req.user._id })
    .populate({
      path: 'toFreelancer',
      select: 'headline category showPhone studentId',
      populate: { path: 'studentId', select: 'name email phone' },
    })
    .sort({ createdAt: -1 });

  const sanitized = requests.map((r) => {
    const obj = r.toObject();
    if (obj.toFreelancer) {
      obj.toFreelancer = serializeFreelancer(obj.toFreelancer, req.user);
    }
    return obj;
  });

  return sendResponse(res, {
    data: { requests: sanitized },
    message: 'Sent contact requests fetched',
  });
});

const updateRequestStatus = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findOne({ studentId: req.user._id });
  if (!profile) {
    throw new ApiError(404, 'Freelancer profile not found');
  }

  const contactRequest = await ContactRequest.findOne({
    _id: req.params.requestId,
    toFreelancer: profile._id,
  });
  if (!contactRequest) {
    throw new ApiError(404, 'Contact request not found');
  }

  contactRequest.status = req.body.status;
  await contactRequest.save();

  await createNotification({
    userId: contactRequest.fromUser,
    type: 'freelancer',
    title: `Contact request ${req.body.status}`,
    message: `Your contact request for "${profile.headline}" was ${req.body.status}.`,
    link: '/freelancers',
  });

  return sendResponse(res, {
    data: { contactRequest },
    message: `Contact request ${req.body.status}`,
  });
});

const verifyFreelancer = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findById(req.params.id).populate(
    'studentId',
    'name email hostelBlock phone'
  );
  if (!profile) {
    throw new ApiError(404, 'Freelancer profile not found');
  }

  const { isVerified } = req.body;
  const before = {
    isVerified: profile.isVerified,
    verifiedBy: profile.verifiedBy,
    verifiedAt: profile.verifiedAt,
  };

  profile.isVerified = isVerified;
  profile.verifiedBy = isVerified ? req.user._id : null;
  profile.verifiedAt = isVerified ? new Date() : null;
  await profile.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isVerified ? 'FREELANCER_VERIFIED' : 'FREELANCER_UNVERIFIED',
    targetModel: 'FreelancerProfile',
    targetId: profile._id,
    before,
    after: {
      isVerified: profile.isVerified,
      verifiedBy: profile.verifiedBy,
      verifiedAt: profile.verifiedAt,
    },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { freelancer: serializeFreelancer(profile, req.user) },
    message: isVerified ? 'Freelancer verified' : 'Freelancer verification removed',
  });
});

const suspendFreelancer = asyncHandler(async (req, res) => {
  const profile = await FreelancerProfile.findById(req.params.id).populate(
    'studentId',
    'name email hostelBlock phone'
  );
  if (!profile) {
    throw new ApiError(404, 'Freelancer profile not found');
  }

  const { isSuspended, reason } = req.body;
  const before = {
    isSuspended: profile.isSuspended,
    suspendedReason: profile.suspendedReason,
  };

  profile.isSuspended = isSuspended;
  profile.suspendedReason = isSuspended ? reason || 'Suspended by admin' : '';
  await profile.save();

  await recordAuditLog({
    actorId: req.user._id,
    actorRole: req.user.role,
    action: isSuspended ? 'FREELANCER_SUSPENDED' : 'FREELANCER_UNSUSPENDED',
    targetModel: 'FreelancerProfile',
    targetId: profile._id,
    before,
    after: {
      isSuspended: profile.isSuspended,
      suspendedReason: profile.suspendedReason,
    },
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: { freelancer: serializeFreelancer(profile, req.user) },
    message: isSuspended ? 'Freelancer suspended' : 'Freelancer unsuspended',
  });
});

module.exports = {
  listFreelancers,
  getMyProfile,
  upsertMyProfile,
  getFreelancer,
  sendContactRequest,
  listIncomingRequests,
  listSentRequests,
  updateRequestStatus,
  verifyFreelancer,
  suspendFreelancer,
};
