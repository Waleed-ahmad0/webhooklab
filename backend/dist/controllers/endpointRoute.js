"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEndpointRequests = exports.webhookendpoint = void 0;
exports.getAllWorkspaceEndpoints = getAllWorkspaceEndpoints;
const prisma_1 = require("../lib/prisma");
const authorizations_1 = require("../lib/authorizations");
const jwt_1 = require("@auth/core/jwt");
async function webhookCreate(owner, repoName, githubAccessToken, selectedEvents, token) {
    const ghRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}/hooks`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${githubAccessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            config: {
                url: `${process.env.BACKEND_URL}/webhook/api/h/${token}`,
                content_type: "json",
            },
            events: selectedEvents,
        }),
    });
    const data = await ghRes.json();
    if (ghRes.ok) {
        return { data, status: ghRes.status };
    }
    return { message: false, status: ghRes.status };
}
const webhookendpoint = async (req, res) => {
    try {
        const token = await (0, jwt_1.getToken)({
            req: { headers: new Headers(req.headers) },
            secret: process.env.AUTH_SECRET
        });
        const userId = req.userId;
        const { name, workspaceId, owner, events, githubRepoId, githubRepo } = req.body;
        const findworkspace = await prisma_1.prisma.workspace.findUnique({ where: { id: workspaceId } });
        if (findworkspace?.ownerId !== userId) {
            return res.status(401).json({ error: 'unauthorized' });
        }
        const selectedEvents = Array.isArray(events) && events.length > 0
            ? events.filter((event) => typeof event === 'string' && event.trim().length > 0)
            : ['*'];
        if (owner && githubRepoId && events) {
            const existingEndpoint = await prisma_1.prisma.endpoint.findFirst({
                where: {
                    workspaceId,
                    githubRepoId
                }
            });
            if (existingEndpoint?.githubhookId) {
                return res.status(400).json({ error: "An endpoint for this GitHub repository already exists in this workspace." });
            }
            else if (existingEndpoint) {
                const repoParts = typeof existingEndpoint.githubRepo === "string"
                    ? existingEndpoint.githubRepo.split("/")
                    : [];
                const [existingOwner, existingRepoName] = repoParts;
                if (!existingOwner || !existingRepoName) {
                    return res.status(400).json({ error: "Invalid GitHub repository configuration for this endpoint." });
                }
                const data = await webhookCreate(existingOwner, existingRepoName, token?.githubAccessToken, selectedEvents, existingEndpoint.token);
                if (data.data && data.status) {
                    await prisma_1.prisma.endpoint.update({
                        where: {
                            id: existingEndpoint.id
                        },
                        data: {
                            githubhookId: data.data.id, events: selectedEvents
                        }
                    });
                    return res.status(data.status).json({ message: 'endpoint connected' });
                }
                else {
                    return res.status(data.status).json({ message: 'failed to connect endpoint' });
                }
            }
            const tempEndpoint = await prisma_1.prisma.endpoint.create({
                data: {
                    name, workspaceId, githubRepoId, events: selectedEvents, githubRepo
                }
            });
            const data = await webhookCreate(owner, name, token?.githubAccessToken, selectedEvents, tempEndpoint.token);
            if (!data.data) {
                await prisma_1.prisma.endpoint.delete({
                    where: { id: tempEndpoint.id }
                });
            }
            else {
                await prisma_1.prisma.endpoint.update({
                    where: { token: tempEndpoint.token },
                    data: { githubhookId: data.data.id },
                });
            }
            return res.status(data.status).json(data);
        }
        else {
            const createEndpoint = await prisma_1.prisma.endpoint.create({
                data: {
                    name, workspaceId
                }
            });
            return res.status(201).json(createEndpoint);
        }
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({ error: 'server error 500 endpoint request hit' });
    }
};
exports.webhookendpoint = webhookendpoint;
const getEndpointRequests = async (req, res) => {
    try {
        const page = Math.max(Number(req.query.page) || 1, 1);
        const limit = Math.min(Number(req.query.limit) || 25, 100);
        const skip = (page - 1) * limit;
        const { endpointId } = req.params;
        const userId = req.userId;
        const checkendpointowner = await (0, authorizations_1.checkEndpointOwnership)(endpointId, userId);
        if ("error" in checkendpointowner)
            return res.status(checkendpointowner.status).json({ error: checkendpointowner.error });
        const [requests, total] = await Promise.all([
            prisma_1.prisma.webhookRequest.findMany({
                where: { endpointId: endpointId },
                orderBy: { receivedAt: "desc" },
                skip,
                take: limit,
            }),
            prisma_1.prisma.webhookRequest.count({
                where: { endpointId: endpointId },
            }),
        ]);
        if (!('endpoint' in checkendpointowner))
            return res.status(404).json({ error: 'Endpoint not found' });
        const modify = {
            requests,
            workspaceName: checkendpointowner.workspace.name,
            endpointName: checkendpointowner.endpoint.name,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
        return res.status(200).json(modify);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json({ error: "Failed to fetch requests" });
    }
};
exports.getEndpointRequests = getEndpointRequests;
async function getAllWorkspaceEndpoints(req, res) {
    try {
        const userId = req.userId;
        const workspaceId = req.params.workspaceId;
        const checkworkspace = await (0, authorizations_1.checkWorkspaceOwnership)(workspaceId, userId);
        if ('error' in checkworkspace) {
            return res.status(checkworkspace.status).json({ error: checkworkspace.error });
        }
        const getallrequestcount = await prisma_1.prisma.webhookRequest.count({
            where: {
                endpoint: {
                    workspaceId: workspaceId
                }
            }
        });
        const now = new Date();
        const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const startOfTomorrow = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);
        const todaysRequest = await prisma_1.prisma.webhookRequest.count({
            where: {
                endpoint: {
                    workspaceId: workspaceId
                },
                receivedAt: {
                    gte: startOfToday,
                    lt: startOfTomorrow
                }
            }
        });
        const getallendpoints = await prisma_1.prisma.endpoint.findMany({
            where: { workspaceId: workspaceId },
            include: {
                _count: {
                    select: {
                        requests: true,
                    },
                },
            },
        });
        const addedworksapcename = { todaysRequest, totalRequests: getallrequestcount, workspaceName: checkworkspace.workspace.name, endpoints: getallendpoints };
        return res.status(200).json(addedworksapcename);
    }
    catch (error) {
        console.error(error);
        return res.status(500).json(error);
    }
}
