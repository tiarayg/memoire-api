import { handleValidation } from "../../utils/validate.js";
import {
  successResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/response.js";
import {
  listMyCapsulesService,
  createCapsuleService,
  joinCapsuleService,
  getCapsuleContentsService,
  confirmOpenCapsuleService,
  deleteCapsuleService,
  leaveCapsuleService,
} from "./service.js";

// GET /capsules (List capsules milik user)
export async function listMyCapsules(req, res) {
  try {
    const data = await listMyCapsulesService(req.user.id, req.query);
    return successResponse(res, "Capsules retrieved successfully.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /capsules (Buat capsule + auto insert creator ke capsule_users)
export async function createCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await createCapsuleService(req.user.id, req.body, req.files);
    return successResponse(res, "Capsule created successfully.", data, 201);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /capsules/join (Join capsule)
export async function joinCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await joinCapsuleService(req.user.id, req.body);
    return successResponse(res, data.message, data, 200);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// GET /capsules/:id/contents (Group contents require all-member confirmation)
export async function getCapsuleContents(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await getCapsuleContentsService(req.user.id, req.params.id);
    return successResponse(res, "Capsule contents retrieved successfully.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /capsules/confirm-open atau POST /capsules/:id/confirm-open (Menyetujui pembukaan capsule)
export async function confirmOpenCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await confirmOpenCapsuleService(
      req.user.id,
      req.params.id,
      req.body
    );
    return successResponse(res, data.message, data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// DELETE /capsules/:id
export async function deleteCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await deleteCapsuleService(req.user.id, req.params.id);
    return successResponse(res, "Capsule deleted successfully.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// DELETE /capsules/:id/membership
export async function leaveCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await leaveCapsuleService(req.user.id, req.params.id);
    return successResponse(res, "You left the capsule successfully.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}
