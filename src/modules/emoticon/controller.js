import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleValidation } from "../../utils/validate.js";
import { successResponse } from "../../utils/response.js";
import {
  getAllEmoticonsService,
  getEmoticonByIdService,
  createEmoticonService,
  updateEmoticonService,
  deleteEmoticonService,
} from "./service.js";

// GET /emoticons
export const getAllEmoticons = asyncHandler(async (req, res) => {
  const data = await getAllEmoticonsService(req.query);
  return successResponse(res, "Emoticons retrieved.", data);
});

// GET /emoticons/:id
export const getEmoticonById = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await getEmoticonByIdService(req.params.id);
  return successResponse(res, "Emoticon retrieved.", data);
});

// POST /emoticons
export const createEmoticon = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await createEmoticonService(req.body);
  return successResponse(res, "Emoticon created.", data, 201);
});

// PUT /emoticons/:id
export const updateEmoticon = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await updateEmoticonService(req.params.id, req.body);
  return successResponse(res, "Emoticon updated.", data);
});

// DELETE /emoticons/:id
export const deleteEmoticon = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  await deleteEmoticonService(req.params.id);
  return successResponse(res, "Emoticon deleted.");
});
