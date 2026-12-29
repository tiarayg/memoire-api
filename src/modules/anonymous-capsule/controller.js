import { handleValidation } from "../../utils/validate.js";
import {
  successResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/response.js";
import {
  getAllAnonymousCapsulesService,
  getAnonymousCapsuleByIdService,
  toggleLikeService,
  listEmoticonsService,
  createAnonymousCapsuleService,
  deleteAnonymousCapsuleService,
} from "./service.js";

// GET /anonymous-capsule/
export async function getAllAnonymousCapsules(req, res) {
  try {
    const data = await getAllAnonymousCapsulesService(req.query, req.user?.id);
    return successResponse(res, "Anonymous capsules retrieved.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// GET /anonymous-capsule/:id
export async function getAnonymousCapsuleById(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await getAnonymousCapsuleByIdService(
      req.params.id,
      req.user?.id
    );
    return successResponse(res, "Anonymous capsule retrieved.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /anonymous-capsule/like
export async function toggleLike(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await toggleLikeService(req.body);
    return successResponse(res, data.message, data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// GET /anonymous-capsule/list-emoticon
export async function listEmoticons(req, res) {
  try {
    const data = await listEmoticonsService();
    return successResponse(res, "Emoticons retrieved.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /anonymous-capsule
export async function createAnonymousCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await createAnonymousCapsuleService(req.body, req.files);
    return successResponse(res, "Anonymous capsule created.", data, 201);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// DELETE /anonymous-capsule/:id
export async function deleteAnonymousCapsule(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await deleteAnonymousCapsuleService(req.params.id, req.user);
    return successResponse(res, "Anonymous capsule deleted.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}
