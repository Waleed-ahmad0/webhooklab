"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.streamEndpointRequests = void 0;
const sseClients_1 = require("../lib/sseClients");
const authorizations_1 = require("../lib/authorizations");
const streamEndpointRequests = async (req, res) => {
    const { endpointId } = req.params;
    const userId = req.userId;
    const checkowner = await (0, authorizations_1.checkEndpointOwnership)(endpointId, userId);
    if ("error" in checkowner)
        return res.status(checkowner.status).json({ error: checkowner.error });
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    (0, sseClients_1.addClient)(endpointId, res);
    req.on("close", () => (0, sseClients_1.removeClient)(endpointId, res));
};
exports.streamEndpointRequests = streamEndpointRequests;
