import { Request, Response, Router } from "express";
import { checkAuth } from "../../middleware/checkAuth";
import { sseHub } from "../../utils/sse";

const router = Router();

router.get("/stream", (req: Request, res: Response) => {
  const unsubscribe = sseHub.subscribeGlobal(res);
  req.on("close", unsubscribe);
});

router.get("/articles/:articleId", (req: Request, res: Response) => {
  const unsubscribe = sseHub.subscribeArticle(req.params.articleId as string, res);
  req.on("close", unsubscribe);
});

router.get("/me", checkAuth(), (req: Request, res: Response) => {
  const unsubscribe = sseHub.subscribeUser(req.user!.userId, res);
  req.on("close", unsubscribe);
});

export const eventsRoutes = router;
