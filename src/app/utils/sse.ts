import { Response } from "express";

type ClientSet = Set<Response>;

class SseHub {
  private articleClients = new Map<string, ClientSet>();
  private userClients = new Map<string, ClientSet>();
  private globalClients: ClientSet = new Set();

  private initHeaders(res: Response) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
  }

  private sendEvent(res: Response, event: string, data: unknown) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Ignore broken pipe; cleanup happens on close
    }
  }

  subscribeArticle(articleId: string, res: Response): () => void {
    this.initHeaders(res);
    if (!this.articleClients.has(articleId)) {
      this.articleClients.set(articleId, new Set());
    }
    const set = this.articleClients.get(articleId)!;
    set.add(res);
    this.sendEvent(res, "connected", { articleId });

    const heartbeat = setInterval(() => {
      try {
        res.write(":ping\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    return () => {
      clearInterval(heartbeat);
      set.delete(res);
      if (set.size === 0) this.articleClients.delete(articleId);
    };
  }

  emitArticle(articleId: string, event: string, data: unknown) {
    const set = this.articleClients.get(articleId);
    if (!set) return;
    for (const res of set) {
      this.sendEvent(res, event, data);
    }
  }

  subscribeUser(userId: string, res: Response): () => void {
    this.initHeaders(res);
    if (!this.userClients.has(userId)) {
      this.userClients.set(userId, new Set());
    }
    const set = this.userClients.get(userId)!;
    set.add(res);
    this.sendEvent(res, "connected", { userId });

    const heartbeat = setInterval(() => {
      try {
        res.write(":ping\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    return () => {
      clearInterval(heartbeat);
      set.delete(res);
      if (set.size === 0) this.userClients.delete(userId);
    };
  }

  emitUser(userId: string, event: string, data: unknown) {
    const set = this.userClients.get(userId);
    if (!set) return;
    for (const res of set) {
      this.sendEvent(res, event, data);
    }
  }

  subscribeGlobal(res: Response): () => void {
    this.initHeaders(res);
    this.globalClients.add(res);
    this.sendEvent(res, "connected", { scope: "global" });

    const heartbeat = setInterval(() => {
      try {
        res.write(":ping\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    return () => {
      clearInterval(heartbeat);
      this.globalClients.delete(res);
    };
  }

  emitGlobal(event: string, data: unknown) {
    for (const res of this.globalClients) {
      this.sendEvent(res, event, data);
    }
  }
}

export const sseHub = new SseHub();
