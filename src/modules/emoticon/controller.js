import { validationResult } from "express-validator";
import {
  successResponse,
  errorResponse,
  serverErrorResponse,
} from "../../utils/response.js";
import {
  getAllEmoticonsService,
  getEmoticonByIdService,
  createEmoticonService,
  updateEmoticonService,
  deleteEmoticonService,
} from "./service.js";

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    errorResponse(res, "Validation failed.", errors.array(), 422);
    return false;
  }
  return true;
}

// GET /emoticons
export async function getAllEmoticons(req, res) {
  try {
    const data = await getAllEmoticonsService(req.query);
    return successResponse(res, "Emoticons retrieved.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// GET /emoticons/:id
export async function getEmoticonById(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await getEmoticonByIdService(req.params.id);
    return successResponse(res, "Emoticon retrieved.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// POST /emoticons
export async function createEmoticon(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await createEmoticonService(req.body);
    return successResponse(res, "Emoticon created.", data, 201);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// PUT /emoticons/:id
export async function updateEmoticon(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    const data = await updateEmoticonService(req.params.id, req.body);
    return successResponse(res, "Emoticon updated.", data);
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}

// DELETE /emoticons/:id
export async function deleteEmoticon(req, res) {
  if (!handleValidation(req, res)) return;
  try {
    await deleteEmoticonService(req.params.id);
    return successResponse(res, "Emoticon deleted.");
  } catch (err) {
    if (err.status) return errorResponse(res, err.message, null, err.status);
    return serverErrorResponse(res, err);
  }
}
