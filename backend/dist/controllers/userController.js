"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getuserdata = getuserdata;
exports.deleteuser = deleteuser;
const prisma_1 = require("../lib/prisma");
const jwt_1 = require("@auth/core/jwt");
async function webhookDelete(owner, repoName, githubhookId, githubAccessToken) {
    const ghRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}/hooks/${githubhookId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${githubAccessToken}` },
    });
    if (ghRes.ok || ghRes.status === 404 || ghRes.status === 204) {
        return {
            status: ghRes.status,
            success: ghRes.ok || ghRes.status === 404,
        };
    }
    return { success: false };
}
async function getuserdata(req, res) {
    try {
        const userId = req.userId;
        if (!userId) {
            return res.status(401).json({ error: 'unauthorized' });
        }
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: userId },
            select: {
                firstName: true,
                lastName: true,
                email: true,
                profileImage: true,
                authMethods: true,
                isActive: true,
                isEmailVerified: true,
                lastLogin: true,
                createdAt: true,
            }
        });
        if (!user) {
            return res.status(404).json({ error: "account not found" });
        }
        res.status(200).json(user);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: 'internal server error' });
    }
}
async function deleteuser(req, res) {
    try {
        const token = await (0, jwt_1.getToken)({
            req: { headers: new Headers(req.headers) },
            secret: process.env.AUTH_SECRET
        });
        const userId = req.userId;
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ error: "email not found" });
        }
        if (!userId) {
            return res.status(401).json({ error: 'unauthorized' });
        }
        const finduser = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!finduser) {
            return res.status(404).json({ error: 'user not found' });
        }
        if (email !== finduser?.email) {
            return res.status(401).json({ error: 'unauthorized' });
        }
        const github_endpoints = await prisma_1.prisma.endpoint.findMany({
            where: {
                workspace: {
                    ownerId: userId
                }, githubhookId: {
                    not: null
                }
            }
        });
        const githubResults = await Promise.all(github_endpoints.map(async (e) => {
            if (!e.githubRepo || !e.githubhookId) {
                return {
                    endpointId: e.id,
                    success: false,
                };
            }
            const [owner, repoName] = e.githubRepo.split("/");
            if (!owner || !repoName) {
                return {
                    endpointId: e.id,
                    success: false,
                };
            }
            try {
                const result = await webhookDelete(owner, repoName, e.githubhookId, token?.githubAccessToken);
                if (result.success) {
                    return {
                        endpointId: e.id,
                        success: true,
                    };
                }
                return {
                    success: false,
                    endpointId: e.id
                };
            }
            catch (error) {
                return {
                    endpointId: e.id,
                    success: false,
                };
            }
        }));
        await prisma_1.prisma.user.delete({ where: { id: finduser?.id } });
        return res.status(200).json({ success: true, message: "user account deleted" });
    }
    catch (error) {
        res.status(500).json({ error: 'internal server error' });
    }
}
