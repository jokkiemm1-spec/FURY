import { Router, type IRouter } from "express";
import healthRouter from "./health";
import qrRouter from "./qr";

const router: IRouter = Router();

router.use(healthRouter);
router.use(qrRouter);

router.get("/", (_req, res) => {
  res.redirect("/api/qr");
});

export default router;
