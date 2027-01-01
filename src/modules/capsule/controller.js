import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleValidation } from "../../utils/validate.js";
import { successResponse } from "../../utils/response.js";
import {
  listMyCapsulesService,
  createCapsuleService,
  listCapsuleDraftsService,
  getCapsuleDraftService,
  createCapsuleDraftService,
  updateCapsuleDraftService,
  sealCapsuleDraftService,
  joinCapsuleService,
  getCapsuleContentsService,
  deleteCapsuleService,
  leaveCapsuleService,
} from "./service.js";

// GET /capsules (List capsules milik user)
export const listMyCapsules = asyncHandler(async (req, res) => {
  const data = await listMyCapsulesService(req.user.id, req.query);
  return successResponse(res, "Capsules retrieved successfully.", data);
});

// POST /capsules (Buat capsule + auto insert creator ke capsule_users)
export const createCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await createCapsuleService(req.user.id, req.body, req.files);
  return successResponse(res, "Capsule created successfully.", data, 201);
});

export const listCapsuleDrafts = asyncHandler(async (req, res) => {
  const data = await listCapsuleDraftsService(req.user.id);
  return successResponse(res, "Capsule drafts retrieved successfully.", data);
});

export const getCapsuleDraft = asyncHandler(async (req, res) => {
  const data = await getCapsuleDraftService(req.user.id, req.params.id);
  return successResponse(res, "Capsule draft retrieved successfully.", data);
});

export const createCapsuleDraft = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await createCapsuleDraftService(req.user.id, req.body, req.files);
  return successResponse(res, "Capsule draft saved successfully.", data, 201);
});

export const updateCapsuleDraft = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await updateCapsuleDraftService(
    req.user.id,
    req.params.id,
    req.body,
    req.files
  );
  return successResponse(res, "Capsule draft updated successfully.", data);
});

export const sealCapsuleDraft = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await sealCapsuleDraftService(
    req.user.id,
    req.params.id,
    req.body,
    req.files
  );
  return successResponse(res, "Capsule sealed successfully.", data);
});

// POST /capsules/join (Join capsule)
export const joinCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await joinCapsuleService(req.user.id, req.body);
  return successResponse(res, data.message, data, 200);
});

// GET /capsules/:id/contents
export const getCapsuleContents = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await getCapsuleContentsService(req.user.id, req.params.id);
  return successResponse(res, "Capsule contents retrieved successfully.", data);
});

// DELETE /capsules/:id
export const deleteCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await deleteCapsuleService(req.user.id, req.params.id);
  return successResponse(res, "Capsule deleted successfully.", data);
});

// DELETE /capsules/:id/membership
export const leaveCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await leaveCapsuleService(req.user.id, req.params.id);
  return successResponse(res, "You left the capsule successfully.", data);
});
