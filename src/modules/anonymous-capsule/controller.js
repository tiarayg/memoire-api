import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleValidation } from "../../utils/validate.js";
import { successResponse } from "../../utils/response.js";
import {
  getAllAnonymousCapsulesService,
  getAnonymousCapsuleByIdService,
  toggleLikeService,
  listEmoticonsService,
  createAnonymousCapsuleService,
  deleteAnonymousCapsuleService,
} from "./service.js";
import { publishAnonymousWallEvent } from "./realtime.js";

// GET /anonymous-capsule/
export const getAllAnonymousCapsules = asyncHandler(async (req, res) => {
  const data = await getAllAnonymousCapsulesService(
    req.query,
    req.user?.id,
    req.user?.is_admin
  );
  return successResponse(res, "Anonymous capsules retrieved.", data);
});

// GET /anonymous-capsule/:id
export const getAnonymousCapsuleById = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await getAnonymousCapsuleByIdService(
    req.params.id,
    req.user?.id,
    req.user?.is_admin
  );
  return successResponse(res, "Anonymous capsule retrieved.", data);
});

// POST /anonymous-capsule/like
export const toggleLike = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await toggleLikeService(
    req.user?.id,
    req.body.anonymous_capsule_id
  );
  publishAnonymousWallEvent(
    {
      type: "like_changed",
      id: data.id,
      likes_count: data.likes_count,
      liked: data.liked,
    },
    { actorUserId: req.user?.id }
  );
  return successResponse(res, data.message, data);
});

// GET /anonymous-capsule/list-emoticon
export const listEmoticons = asyncHandler(async (req, res) => {
  const data = await listEmoticonsService();
  return successResponse(res, "Emoticons retrieved.", data);
});

// POST /anonymous-capsule
export const createAnonymousCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await createAnonymousCapsuleService(
    req.user?.id,
    req.body,
    req.files
  );
  publishAnonymousWallEvent(
    { type: "post_created", item: data },
    { actorUserId: req.user?.id }
  );
  return successResponse(res, "Anonymous capsule created.", data, 201);
});

// DELETE /anonymous-capsule/:id
export const deleteAnonymousCapsule = asyncHandler(async (req, res) => {
  if (!handleValidation(req, res)) return;
  const data = await deleteAnonymousCapsuleService(req.params.id, req.user);
  publishAnonymousWallEvent({
    type: "post_deleted",
    id: data.id,
  });
  return successResponse(res, "Anonymous capsule deleted.", data);
});
