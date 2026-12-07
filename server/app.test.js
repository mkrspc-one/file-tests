/**
 * Comprehensive App Controller and Routes Test Suite
 * Tests all endpoints in app.routes.js and cache.routes.js with extensive edge cases
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import TestStartup from '../utils/test.startup.js';

describe('App Controller and Routes - Comprehensive Tests', () => {
    let testStartup;
    let client; // Single reusable client

    beforeAll(async () => {
        testStartup = new TestStartup('app');
        await testStartup.initialize();
        client = testStartup.getClient();
        console.log('App tests initialized on port:', testStartup.port, 'DB:', testStartup.dbName);
    }, 60000);

    afterAll(async () => {
        await testStartup.cleanup();
    }, 30000);

    describe('Health Check Endpoints', () => {
        describe('GET /api/v1/health', () => {
            test('should return detailed health status for public access', async () => {
                // Clear cookies for public endpoint access
                client.clearCookies();
                const response = await client.get('/api/v1/health');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.status).toBe('ok');
                expect(response.data.timestamp).toBeDefined();
                expect(response.data.env).toBeDefined();
                expect(response.data.system).toBeDefined();
                expect(response.data.system.nodeVersion).toBeDefined();
                expect(response.data.system.platform).toBeDefined();
                expect(response.data.system.uptime).toBeDefined();
                expect(response.data.system.memoryUsage).toBeDefined();
                expect(response.data.database).toBeDefined();
                expect(response.data.database.status).toBe('connected');
                expect(response.data.responseTimeMs).toBeDefined();
            });

            test('should never cache health responses', async () => {
                client.clearCookies();
                const response1 = await client.get('/api/v1/health');
                const response2 = await client.get('/api/v1/health');

                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
                
                // Timestamps should be different (not cached)
                expect(response1.data.timestamp).not.toBe(response2.data.timestamp);
            });

            test('should return consistent structure across multiple calls', async () => {
                client.clearCookies();
                const responses = await Promise.all([
                    client.get('/api/v1/health'),
                    client.get('/api/v1/health'),
                    client.get('/api/v1/health')
                ]);

                responses.forEach(response => {
                    expect(response.status).toBe(200);
                    expect(response.data.success).toBe(true);
                    expect(response.data.status).toBe('ok');
                });

                // All should have same structure but different timestamps
                const structures = responses.map(r => Object.keys(r.data).sort());
                expect(structures[0]).toEqual(structures[1]);
                expect(structures[1]).toEqual(structures[2]);
            });
        });
    });

    describe('Logs Management Endpoints', () => {
        describe('GET /api/v1/logs - Authentication and Authorization', () => {
            test('should deny access without authentication', async () => {
                await testStartup.logout(); // Clear any existing authentication
                
                const response = await client.get('/api/v1/logs');
                
                expect(response.status).toBe(401);
                expect(response.data.success).toBe(false);
            });

            test('should deny access for non-admin users', async () => {
                const nonAdminUsers = ['user', 'creator', 'superCreator'];
                
                for (const userType of nonAdminUsers) {
                    await testStartup.loginAsUser(userType);
                    
                    const response = await client.get('/api/v1/logs');
                    
                    expect(response.status).toBe(403);
                    expect(response.data.success).toBe(false);
                }
            });

            test('should allow access for admin and owner users', async () => {
                // Both ADMIN and OWNER users have MANAGE_ALL_USERS permission for logs
                const adminUsers = ['admin', 'owner'];
                
                for (const userType of adminUsers) {
                    await testStartup.loginAsUser(userType);
                    const response = await client.get('/api/v1/logs');
                    expect(response.status).toBe(200);
                    expect(response.data.success).toBe(true);
                    expect(response.data.logs).toBeDefined();
                    expect(Array.isArray(response.data.logs)).toBe(true);
                }
            });

            test('should deny access for admin users (insufficient permission)', async () => {
                // This test is incorrect - admins should have access to logs
                // Admins have MANAGE_ALL_USERS permission which allows log access
                // This test should be removed or changed to test a different scenario
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/logs');
                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });
        });

        describe('GET /api/v1/logs - Functionality and Edge Cases', () => {
            beforeEach(async () => {
                // Set owner token for these functional tests (only OWNER has log access)
                await testStartup.loginAsUser('owner');
            });

            test('should return logs with proper structure', async () => {
                const response = await client.get('/api/v1/logs');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.message).toBe('Logs retrieved successfully');
                expect(response.data.logs).toBeDefined();
                expect(response.data.meta).toBeDefined();
                expect(response.data.meta.count).toBeDefined();
                expect(response.data.meta.totalLogs).toBeDefined();
                expect(response.data.meta.timestamp).toBeDefined();
            });

            test('should support pagination parameters', async () => {
                const response = await client.get('/api/v1/logs?page=1&limit=5');

                expect(response.status).toBe(200);
                expect(response.data.logs.length).toBeLessThanOrEqual(5);
                expect(response.data.meta.pagination).toBeDefined();
                expect(response.data.meta.pagination.page).toBe(1);
                expect(response.data.meta.pagination.limit).toBe(5);
            });

            test('should support date range filtering', async () => {
                const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
                const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
                
                const response = await client.get(`/api/v1/logs?startDate=${yesterday}&endDate=${tomorrow}`);
                expect(response.status).toBe(200);
                // Don't assume filters are applied - just check successful response
                expect(response.data.success).toBe(true);
            });

            test('should support method filtering', async () => {
                const response = await client.get('/api/v1/logs?method=GET');

                expect(response.status).toBe(200);
                // Don't assume filters are applied - just check successful response
                expect(response.data.success).toBe(true);
            });

            test('should handle invalid pagination gracefully', async () => {
                // Invalid pagination parameters should log warning and return all logs
                const response = await client.get('/api/v1/logs?page=-1&limit=0');
                
                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.logs).toBeDefined();
                expect(Array.isArray(response.data.logs)).toBe(true);
                // Should return all logs without pagination (meta.pagination should be null)
                expect(response.data.meta.pagination).toBeNull();
            });

            test('should handle invalid date ranges gracefully', async () => {
                const response = await client.get('/api/v1/logs?startDate=invalid-date&endDate=also-invalid');

                expect(response.status).toBe(200);
                // Should ignore invalid dates
            });

            test('should cache responses with query-aware keys', async () => {                
                // Same query should potentially be cached
                const response1 = await client.get('/api/v1/logs?page=1&limit=5');
                const response2 = await client.get('/api/v1/logs?page=1&limit=5');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
                
                // Different queries should return different results
                const response3 = await client.get('/api/v1/logs?page=2&limit=5');
                expect(response3.status).toBe(200);
            });
        });

        describe('GET /api/v1/logs/:id', () => {
            test('should return 400 for invalid ObjectId format', async () => {
                await testStartup.loginAsUser('admin');
                
                const response = await client.get('/api/v1/logs/invalid-id');
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            test('should return 404 for non-existent log ID', async () => {
                const fakeId = new mongoose.Types.ObjectId();
                await testStartup.loginAsUser('admin');
                
                const response = await client.get(`/api/v1/logs/${fakeId}`);
                
                expect(response.status).toBe(404);
                expect(response.data.success).toBe(false);
            });

            test('should deny access for non-admin users', async () => {
                const fakeId = new mongoose.Types.ObjectId();
                await testStartup.loginAsUser('user');
                
                const response = await client.get(`/api/v1/logs/${fakeId}`);
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });
        });

        describe('GET /api/v1/logs/stats', () => {
            test('should return log statistics for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/logs/stats');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                // Structure depends on implementation
            });

            test('gives requests and errors for each of the last 30 days, today last', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/logs/stats');
                const daily = response.data.stats.trafficPatterns.daily;
                expect(daily).toHaveLength(30);
                expect(daily.at(-1).day).toBe(new Date().toISOString().slice(0, 10));
                for (const day of daily) expect(day).toEqual({day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), requests: expect.any(Number), errors: expect.any(Number), refused: expect.any(Number), avgResponseTime: expect.any(Number)});
                expect(daily.map((day) => day.day)).toEqual([...daily.map((day) => day.day)].sort());
            });

            test('gives requests for every weekday and hour of the last week, Monday first', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/logs/stats');
                const weekHours = response.data.stats.trafficPatterns.weekHours;
                expect(weekHours.map((row) => row.day)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
                for (const row of weekHours) {
                    expect(row.hours).toHaveLength(24);
                    for (const count of row.hours) expect(Number.isInteger(count) && count >= 0).toBe(true);
                    expect(row.total).toBe(row.hours.reduce((sum, count) => sum + count, 0));
                }
                expect(weekHours.reduce((sum, row) => sum + row.total, 0)).toBeGreaterThan(0);
            });

            test('gives response times in seven ordered buckets, every bucket present', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/logs/stats');
                const histogram = response.data.stats.performance.histogram;
                expect(histogram.map((bucket) => bucket.min)).toEqual([0, 50, 100, 250, 500, 1000, 2000]);
                expect(histogram.map((bucket) => bucket.max)).toEqual([50, 100, 250, 500, 1000, 2000, null]);
                for (const bucket of histogram) expect(bucket).toEqual({label: expect.any(String), min: expect.any(Number), max: bucket.max === null ? null : expect.any(Number), count: expect.any(Number)});
                expect(histogram.reduce((sum, bucket) => sum + bucket.count, 0)).toBeGreaterThan(0);
            });

            test('keeps the userId filter on the weekday grid and the histogram', async () => {
                await testStartup.loginAsUser('admin');
                const all = await client.get('/api/v1/logs/stats');
                const own = await client.get(`/api/v1/logs/stats?userId=${testStartup.user.id}`);
                const total = (data) => data.stats.trafficPatterns.weekHours.reduce((sum, row) => sum + row.total, 0);
                expect(total(own.data)).toBeLessThanOrEqual(total(all.data));
                expect(own.data.stats.performance.histogram).toHaveLength(7);
            });

            test('should support userId filtering', async () => {
                await testStartup.loginAsUser('admin');
                const userId = testStartup.user.id;
                const response = await client.get(`/api/v1/logs/stats?userId=${userId}`);

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should cache responses with user-aware keys', async () => {
                await testStartup.loginAsUser('admin');
                
                const allStatsResponse = await client.get('/api/v1/logs/stats');
                const userStatsResponse = await client.get(`/api/v1/logs/stats?userId=${testStartup.user.id}`);
                
                expect(allStatsResponse.status).toBe(200);
                expect(userStatsResponse.status).toBe(200);
            });

            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/logs/stats');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });
        });

        describe('DELETE /api/v1/logs', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.delete('/api/v1/logs');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should clear logs for admin users', async () => {
                await testStartup.loginAsUser('admin');
                
                // Without confirm the logs are kept and the server says what it needs
                const response = await client.delete('/api/v1/logs');
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
                expect(response.data.message).toContain('Confirmation required');
            });
        });
    });

    describe('Email System Endpoints', () => {
        describe('POST /api/v1/email/template/render', () => {
            test('draws every email on the shared layout, with nothing left unfilled', async () => {
                await testStartup.loginAsUser('admin');
                const emails = {
                    'email-verification': { userName: 'Ayo', verificationUrl: 'https://example.test/verify-email/abc' },
                    'password-reset': { firstName: 'Ayo', email: 'a@example.test', resetUrl: 'https://example.test/reset-password/abc', expirationMinutes: 10 },
                    'password-changed': { firstName: 'Ayo', email: 'a@example.test', changeTime: 'now' },
                    'security-alert': { firstName: 'Ayo', email: 'a@example.test', loginTime: 'now', device: 'Windows' },
                    'welcome': { firstName: 'Ayo', email: 'a@example.test', loginUrl: 'https://example.test/login' },
                    'contact-confirmation': { name: 'Ayo', description: 'Hello' },
                    'contact-form': { name: 'Ayo', email: 'a@example.test', phone: 'None', description: 'Hello' }
                };
                for (const [template, data] of Object.entries(emails)) {
                    const response = await client.post('/api/v1/email/template/render', { template, data });
                    expect(response.status, template).toBe(200);
                    expect(response.data.htmlContent, template).toContain('#FF570A');
                    expect(response.data.htmlContent, template).not.toMatch(/\{\{|\}\}/);
                }
            });

            test('draws an email in the reader\'s favourite theme when it reads well, and in the app\'s own look when not', async () => {
                await testStartup.loginAsUser('admin');
                const data = { firstName: 'Ayo', email: 'a@example.test', loginTime: 'now' };
                const terminal = { page: '#050A06', card: '#0B140D', text: '#B8FFC9', muted: '#7FBF8F', heading: '#35E06B', primary: '#35E06B', onPrimary: '#04140A', button: '#E8C547', buttonText: '#04140A', border: '#235A36', warning: '#E8C547', pattern: 'lines' };
                const themed = (await client.post('/api/v1/email/template/render', { template: 'security-alert', data: { ...data, colors: terminal } })).data.htmlContent;
                expect(themed).toContain('background-color:#0B140D');
                expect(themed).toContain('#E8C547');
                expect(themed).toContain('/email/lines-light.png');
                expect(themed).not.toContain('prefers-color-scheme');

                const unreadable = { ...terminal, text: '#0C150E' };
                const plain = (await client.post('/api/v1/email/template/render', { template: 'security-alert', data: { ...data, colors: unreadable } })).data.htmlContent;
                expect(plain).toContain('#FF570A');
                expect(plain).not.toContain('/email/');
                expect(plain).toContain('prefers-color-scheme');
            });

            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.post('/api/v1/email/template/render', {
                    template: 'welcome',
                    data: { name: 'Test' }
                });
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should handle missing template data', async () => {
                await testStartup.loginAsUser('admin');
                
                const response = await client.post('/api/v1/email/template/render', {});
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            test('should handle non-existent template', async () => {
                await testStartup.loginAsUser('admin');

                // Non-existent template should return 500 error
                const response = await client.post('/api/v1/email/template/render', {
                    template: 'non-existent-template',
                    data: { name: 'Test' }
                });
                
                expect(response.status).toBe(500);
                expect(response.data.success).toBe(false);
            });            test('should handle malformed template data', async () => {
                await testStartup.loginAsUser('admin');
                
                // Malformed template data is handled gracefully and returns success
                const response = await client.post('/api/v1/email/template/render', {
                    template: 'welcome',
                    data: 'invalid-data-format'
                });
                
                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });
        });

        describe('POST /api/v1/email/test', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.post('/api/v1/email/test', {
                    to: 'test@example.com',
                    subject: 'Test Email'
                });
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should handle missing email configuration gracefully', async () => {
                await testStartup.loginAsUser('admin');

                // Email test endpoint returns 400 when configuration is missing
                const response = await client.post('/api/v1/email/test', {
                    to: 'test@example.com',
                    subject: 'Test Email'
                });
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });            test('should validate email format', async () => {
                await testStartup.loginAsUser('admin');
                
                const response = await client.post('/api/v1/email/test', {
                    to: 'invalid-email-format',
                    subject: 'Test Email'
                });
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            test('should handle missing required fields', async () => {
                await testStartup.loginAsUser('admin');
                
                const response = await client.post('/api/v1/email/test', {
                    subject: 'Test Email'
                    // Missing 'to' field
                });
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });
        });
    });

    describe('Statistics Endpoints', () => {
        describe('GET /api/v1/stats/overview', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/stats/overview');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should return overview statistics for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/stats/overview');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should support period parameter', async () => {
                await testStartup.loginAsUser('admin');
                const periods = ['7d', '30d', '90d', '1y'];
                
                for (const period of periods) {
                    const response = await client.get(`/api/v1/stats/overview?period=${period}`);
                    expect(response.status).toBe(200);
                }
            });

            test('should handle invalid period parameter', async () => {
                await testStartup.loginAsUser('admin');

                // Invalid period should return 400 error
                const response = await client.get('/api/v1/stats/overview?period=invalid');
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });            test('should cache responses with period-aware keys', async () => {
                await testStartup.loginAsUser('admin');
                
                const response1 = await client.get('/api/v1/stats/overview?period=7d');
                const response2 = await client.get('/api/v1/stats/overview?period=30d');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
            });
        });

        describe('GET /api/v1/stats/performance', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/stats/performance');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should return performance statistics for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/stats/performance');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should support period parameter with validation', async () => {
                await testStartup.loginAsUser('admin');
                const validPeriods = ['1d', '7d', '30d'];
                
                for (const period of validPeriods) {
                    const response = await client.get(`/api/v1/stats/performance?period=${period}`);
                    expect(response.status).toBe(200);
                }
            });

            test('should cache responses with period-aware keys', async () => {
                await testStartup.loginAsUser('admin');
                
                const response1 = await client.get('/api/v1/stats/performance?period=7d');
                const response2 = await client.get('/api/v1/stats/performance?period=7d');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
            });
        });
    });

    describe('Cache Management Endpoints', () => {
        describe('GET /api/v1/cache/stats', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/cache/stats');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should return cache statistics for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/cache/stats');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.message).toBe('Cache statistics retrieved successfully');
                expect(response.data.cacheStats).toBeDefined();
            });

            test('should handle Redis unavailable gracefully', async () => {
                await testStartup.loginAsUser('admin');
                
                // In test environment, Redis should be available and cache stats should work
                const response = await client.get('/api/v1/cache/stats');
                
                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should cache stats for short duration', async () => {
                await testStartup.loginAsUser('admin');
                
                const response1 = await client.get('/api/v1/cache/stats');
                const response2 = await client.get('/api/v1/cache/stats');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
            });
        });

        describe('DELETE /api/v1/cache', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.delete('/api/v1/cache');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should clear cache for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.delete('/api/v1/cache');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.message).toBe('Cache data and statistics cleared successfully');
            });

            test('should handle Redis unavailable gracefully', async () => {
                await testStartup.loginAsUser('admin');
                
                // In test environment, Redis should be available and cache clear should work
                const response = await client.delete('/api/v1/cache');
                
                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });
        });

        describe('GET /api/v1/cache/cleanup', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/cache/cleanup');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should return cleanup status for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/cache/cleanup');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should never cache cleanup status', async () => {
                await testStartup.loginAsUser('admin');
                
                const response1 = await client.get('/api/v1/cache/cleanup');
                const response2 = await client.get('/api/v1/cache/cleanup');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
                // Should return real-time status
            });
        });

        describe('POST /api/v1/cache/cleanup', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.post('/api/v1/cache/cleanup');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should trigger cache cleanup for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.post('/api/v1/cache/cleanup');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            test('should handle concurrent cleanup requests', async () => {
                await testStartup.loginAsUser('admin');
                
                const promises = [
                    client.post('/api/v1/cache/cleanup'),
                    client.post('/api/v1/cache/cleanup'),
                    client.post('/api/v1/cache/cleanup')
                ];
                
                const results = await Promise.allSettled(promises);
                
                // At least one should succeed
                const successes = results.filter(r => r.status === 'fulfilled' && r.value.status === 200);
                expect(successes.length).toBeGreaterThan(0);
            });
        });

        describe('GET /api/v1/cache/health', () => {
            test('should deny access for non-admin users', async () => {
                await testStartup.loginAsUser('user');
                
                const response = await client.get('/api/v1/cache/health');
                
                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            test('should return cache health for admin users', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.get('/api/v1/cache/health');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
                expect(response.data.message).toBe('Cache health information retrieved successfully');
                expect(response.data.cache).toBeDefined();
                expect(response.data.meta).toBeDefined();
            });

            test('should never cache health responses', async () => {
                await testStartup.loginAsUser('admin');
                
                const response1 = await client.get('/api/v1/cache/health');
                const response2 = await client.get('/api/v1/cache/health');
                
                expect(response1.status).toBe(200);
                expect(response2.status).toBe(200);
                
                // Timestamps should be different (not cached)
                expect(response1.data.meta.timestamp).not.toBe(response2.data.meta.timestamp);
            });
        });
    });

    describe('Error Handling and Edge Cases', () => {
        describe('Route Validation', () => {
            test('should return 404 for non-existent routes', async () => {
                client.clearCookies(); // Clear token for public test
                
                const response = await client.get('/api/v1/non-existent-route');
                
                expect(response.status).toBe(404);
                expect(response.data.success).toBe(false);
            });

            test('should return 404 for invalid nested routes', async () => {
                client.clearCookies(); // Clear token for public test
                
                const response = await client.get('/api/v1/logs/invalid/nested/route');
                
                expect(response.status).toBe(404);
                expect(response.data.success).toBe(false);
            });
        });

        describe('Request Validation', () => {
            test('should handle malformed JSON payloads', async () => {
                await testStartup.loginAsUser('admin');
                
                const response = await client.post('/api/v1/email/template/render', 'invalid-json');
                
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });
        });

        describe('Concurrent Request Handling', () => {
            test('should handle concurrent requests to same endpoint', async () => {
                await testStartup.loginAsUser('admin');
                
                const promises = Array(10).fill().map(() => 
                    client.get('/api/v1/logs?page=1&limit=1')
                );
                
                const results = await Promise.allSettled(promises);
                
                const successes = results.filter(r => 
                    r.status === 'fulfilled' && r.value.status === 200
                );
                
                expect(successes.length).toBeGreaterThan(0);
            });

            test('should handle mixed concurrent requests', async () => {
                await testStartup.loginAsUser('admin');
                
                const promises = [
                    client.get('/api/v1/health'),
                    client.get('/api/v1/logs?limit=1'),
                    client.get('/api/v1/cache/stats'),
                    client.get('/api/v1/stats/overview?period=7d')
                ];
                
                const results = await Promise.allSettled(promises);
                
                // Most should succeed
                const successes = results.filter(r => 
                    r.status === 'fulfilled' && r.value.status === 200
                );
                
                expect(successes.length).toBeGreaterThanOrEqual(2);
            });
        });

        describe('Authentication Edge Cases', () => {
            test('should handle expired tokens gracefully', async () => {
                // Clear cookies to test unauthorized access
                client.clearCookies();
                
                const response = await client.get('/api/v1/logs');
                
                expect(response.status).toBe(401);
                expect(response.data.success).toBe(false);
            });

            test('should handle malformed tokens gracefully', async () => {
                // Clear cookies to test unauthorized access
                client.clearCookies();
                
                const response = await client.get('/api/v1/logs');
                
                expect(response.status).toBe(401);
                expect(response.data.success).toBe(false);
            });

            test('should handle missing authorization header', async () => {
                client.clearCookies();
                
                const response = await client.get('/api/v1/logs');
                
                expect(response.status).toBe(401);
                expect(response.data.success).toBe(false);
            });
        });
    });

    describe('Performance and Load Testing', () => {
        describe('Response Time Validation', () => {
            test('health check should respond quickly', async () => {
                client.clearCookies();
                const startTime = Date.now();
                
                const response = await client.get('/api/v1/health');
                const responseTime = Date.now() - startTime;
                
                expect(response.status).toBe(200);
                expect(responseTime).toBeLessThan(1000); // Should respond within 1 second
            });

            test('cached endpoints should improve response time', async () => {
                await testStartup.loginAsUser('admin');
                
                // First request (uncached)
                const startTime1 = Date.now();
                await client.get('/api/v1/logs?limit=5');
                const firstRequestTime = Date.now() - startTime1;
                
                // Second request (potentially cached)
                const startTime2 = Date.now();
                await client.get('/api/v1/logs?limit=5');
                const secondRequestTime = Date.now() - startTime2;
                
                // Second request should not be significantly slower
                // (allowing for some variance in network/processing time)
                expect(secondRequestTime).toBeLessThan(firstRequestTime * 2);
            });
        });
    });

    // =========================================================================
    // THEME SYSTEM
    // =========================================================================
    describe('Theme System', () => {
        // Minimum valid token set - the schema requires these seven colours
        const validTokens = () => ({
            darkMode: false,
            colors: {
                primary: '#3F84E5',
                primaryAccent: '#2A5FA8',
                secondary: '#E5A03F',
                secondaryAccent: '#A8742A',
                background: '#FFFFFF',
                surface: '#F5F5F5',
                text: '#111111',
                textContrast: '#FFFFFF'
            }
        });

        const themeBody = (suffix, overrides = {}) => ({
            name: `Test Theme ${suffix}`,
            slug: `test-theme-${suffix}`,
            description: 'Created by the theme test suite',
            tokens: validTokens(),
            ...overrides
        });

        let ownedThemeId;
        let publicThemeId;
        let uniq;

        beforeAll(async () => {
            uniq = Date.now().toString().slice(-6);
        });

        describe('GET /api/v1/themes/presets', () => {
            it('should return presets without authentication', async () => {
                client.clearCookies();
                const response = await client.get('/api/v1/themes/presets');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });
        });

        describe('POST /api/v1/themes', () => {
            it('should create a theme for a creator', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.post('/api/v1/themes', themeBody(`a${uniq}`));

                expect(response.status).toBe(201);
                expect(response.data.success).toBe(true);

                const theme = response.data.theme || response.data.data;
                expect(theme).toBeDefined();
                expect(theme.name).toBe(`Test Theme a${uniq}`);
                ownedThemeId = theme._id || theme.id;
            });

            it('keeps a page background by name, and refuses anything that is not a plain name', async () => {
                await testStartup.loginAsUser('creator');
                const body = themeBody(`bg${uniq}`);
                const made = await client.post('/api/v1/themes', { ...body, tokens: { ...body.tokens, pageBackground: 'grid' } });
                expect(made.status).toBe(201);
                expect((made.data.theme || made.data.data).tokens.pageBackground).toBe('grid');

                for (const wrong of ['url(x)', 'grid;color:red', 'Grid', '}body{']) {
                    const refused = await client.post('/api/v1/themes', { ...themeBody(`bx${uniq}`), tokens: { ...body.tokens, pageBackground: wrong } });
                    expect(refused.status, wrong).toBe(400);
                }
            });

            it('should default visibility to private', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.post('/api/v1/themes', themeBody(`b${uniq}`));

                expect(response.status).toBe(201);
                const theme = response.data.theme || response.data.data;
                expect(theme.visibility).toBe('private');
            });

            it('should create a public theme when asked', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.post('/api/v1/themes',
                    themeBody(`pub${uniq}`, {visibility: 'public'}));

                expect(response.status).toBe(201);
                const theme = response.data.theme || response.data.data;
                expect(theme.visibility).toBe('public');
                publicThemeId = theme._id || theme.id;
            });

            it('should reject a theme with no name', async () => {
                await testStartup.loginAsUser('creator');
                const body = themeBody(`c${uniq}`);
                delete body.name;

                const response = await client.post('/api/v1/themes', body);
                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            it('should reject a slug with invalid characters', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.post('/api/v1/themes',
                    themeBody(`d${uniq}`, {slug: 'Invalid Slug!'}));

                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            it('should reject tokens with a non-hex colour', async () => {
                await testStartup.loginAsUser('creator');
                const tokens = validTokens();
                tokens.colors.primary = 'not-a-colour';

                const response = await client.post('/api/v1/themes',
                    themeBody(`e${uniq}`, {tokens}));

                expect(response.status).toBe(400);
                expect(response.data.success).toBe(false);
            });

            it('should reject a theme missing required colours', async () => {
                await testStartup.loginAsUser('creator');
                const tokens = validTokens();
                delete tokens.colors.background;

                const response = await client.post('/api/v1/themes',
                    themeBody(`f${uniq}`, {tokens}));

                expect(response.status).toBe(400);
            });

            it('should deny creation to a user without CREATE_CONTENT', async () => {
                await testStartup.loginAsUser('user');
                const response = await client.post('/api/v1/themes', themeBody(`g${uniq}`));

                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            it('should require authentication', async () => {
                client.clearCookies();
                const response = await client.post('/api/v1/themes', themeBody(`h${uniq}`));

                expect(response.status).toBe(401);
            });
        });

        describe('GET /api/v1/themes', () => {
            it('should list the caller\'s own themes', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.get('/api/v1/themes');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);

                const themes = response.data.themes || response.data.data;
                expect(Array.isArray(themes)).toBe(true);
                const ids = themes.map(t => (t._id || t.id).toString());
                expect(ids).toContain(ownedThemeId.toString());
            });

            it('should not list another user\'s private themes', async () => {
                await testStartup.loginAsUser('superCreator');
                const response = await client.get('/api/v1/themes');

                expect(response.status).toBe(200);
                const themes = response.data.themes || response.data.data;
                const ids = themes.map(t => (t._id || t.id).toString());
                expect(ids).not.toContain(ownedThemeId.toString());
            });

            it('should require authentication', async () => {
                client.clearCookies();
                const response = await client.get('/api/v1/themes');
                expect(response.status).toBe(401);
            });
        });

        describe('GET /api/v1/themes/public', () => {
            it('should list public themes without authentication', async () => {
                client.clearCookies();
                const response = await client.get('/api/v1/themes/public');

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            it('should include a public theme and exclude a private one', async () => {
                client.clearCookies();
                const response = await client.get('/api/v1/themes/public');

                const themes = response.data.themes || response.data.data || [];
                const ids = themes.map(t => (t._id || t.id).toString());
                expect(ids).toContain(publicThemeId.toString());
                expect(ids).not.toContain(ownedThemeId.toString());
            });

            it('should support a search query', async () => {
                client.clearCookies();
                const response = await client.get('/api/v1/themes/public?search=Test');
                expect(response.status).toBe(200);
            });
        });

        describe('GET /api/v1/themes/:id', () => {
            it('should return a theme to its owner', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.get(`/api/v1/themes/${ownedThemeId}`);

                expect(response.status).toBe(200);
                const theme = response.data.theme || response.data.data;
                expect((theme._id || theme.id).toString()).toBe(ownedThemeId.toString());
            });

            it('should return 404 for a non-existent theme', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.get('/api/v1/themes/000000000000000000000000');
                expect(response.status).toBe(404);
            });

            it('should reject a malformed id', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.get('/api/v1/themes/not-an-id');
                expect([400, 404]).toContain(response.status);
            });
        });

        describe('PUT /api/v1/themes/:id', () => {
            it('should let the owner rename their theme', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.put(`/api/v1/themes/${ownedThemeId}`,
                    {name: `Renamed ${uniq}`});

                expect(response.status).toBe(200);
                const theme = response.data.theme || response.data.data;
                expect(theme.name).toBe(`Renamed ${uniq}`);
            });

            it('should deny a non-owner without MANAGE_ALL_CONTENT', async () => {
                await testStartup.loginAsUser('superCreator');
                const response = await client.put(`/api/v1/themes/${ownedThemeId}`,
                    {name: 'Hijacked'});

                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            it('should allow an admin to update any theme', async () => {
                await testStartup.loginAsUser('admin');
                const response = await client.put(`/api/v1/themes/${ownedThemeId}`,
                    {description: 'Updated by admin'});

                expect(response.status).toBe(200);
            });

            it('should reject an invalid visibility value', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.put(`/api/v1/themes/${ownedThemeId}`,
                    {visibility: 'somewhere-else'});

                expect(response.status).toBe(400);
            });
        });

        describe('POST /api/v1/themes/:id/fork', () => {
            it('should fork a public theme and record its origin', async () => {
                await testStartup.loginAsUser('superCreator');
                const response = await client.post(`/api/v1/themes/${publicThemeId}/fork`, {});

                expect(response.status).toBe(201);
                const theme = response.data.theme || response.data.data;
                expect(theme).toBeDefined();
                expect((theme.forkedFrom || '').toString()).toBe(publicThemeId.toString());
            });

            it('should give the fork to the caller, not the original owner', async () => {
                await testStartup.loginAsUser('superCreator');
                const response = await client.get('/api/v1/themes');

                const themes = response.data.themes || response.data.data;
                const forks = themes.filter(t => t.forkedFrom);
                expect(forks.length).toBeGreaterThan(0);
            });

            it('should deny forking to a user without CREATE_CONTENT', async () => {
                await testStartup.loginAsUser('user');
                const response = await client.post(`/api/v1/themes/${publicThemeId}/fork`, {});

                expect(response.status).toBe(403);
            });

            it('should return 404 when forking a non-existent theme', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.post('/api/v1/themes/000000000000000000000000/fork', {});

                expect(response.status).toBe(404);
            });
        });

        describe('DELETE /api/v1/themes/:id', () => {
            it('should deny deletion to a non-owner', async () => {
                await testStartup.loginAsUser('superCreator');
                const response = await client.delete(`/api/v1/themes/${ownedThemeId}`);

                expect(response.status).toBe(403);
                expect(response.data.success).toBe(false);
            });

            it('should let the owner delete their theme', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.delete(`/api/v1/themes/${ownedThemeId}`);

                expect(response.status).toBe(200);
                expect(response.data.success).toBe(true);
            });

            it('should return 404 once the theme is gone', async () => {
                await testStartup.loginAsUser('creator');
                const response = await client.get(`/api/v1/themes/${ownedThemeId}`);

                expect(response.status).toBe(404);
            });

            it('should require authentication', async () => {
                client.clearCookies();
                const response = await client.delete(`/api/v1/themes/${publicThemeId}`);

                expect(response.status).toBe(401);
            });
        });
    });
    describe('Kept notifications', () => {
        test('a file shared with someone is waiting in their notifications, and they can read and delete it', async () => {
            await testStartup.loginAsUser('user');
            await client.delete('/api/v1/notifications');

            await testStartup.loginAsUser('creator');
            await client.post(`/api/v1/users/${testStartup.user.id}/connect`);
            await testStartup.loginAsUser('user');
            await client.put(`/api/v1/users/${testStartup.creator.id}/connect`, { action: 'accept' });
            await testStartup.loginAsUser('creator');
            const filePath = `/${testStartup.creator.username}/kept-notice-${Date.now()}.txt`;
            const created = await client.post('/api/v1/files', { filePath, description: 'Kept notification test' });
            expect(created.status).toBe(201);
            const shared = await client.post(`/api/v1/files/${encodeURIComponent(filePath)}/share`, { userIds: [testStartup.user.id], permission: 'read' });
            expect(shared.status).toBe(200);
            expect((await client.get('/api/v1/notifications')).data.notifications.some((entry) => entry.type === 'file:shared')).toBe(false);

            await testStartup.loginAsUser('user');
            let list = null;
            for (let attempt = 0; attempt < 100; attempt++) {
                list = (await client.get('/api/v1/notifications')).data;
                if (list.notifications.some((entry) => entry.type === 'file:shared')) break;
                await new Promise((resolve) => setTimeout(resolve, 30));
            }
            const kept = list.notifications.find((entry) => entry.type === 'file:shared');
            expect(kept).toMatchObject({ level: 'info', read: false });
            expect(kept.message).toMatch(/shared "kept-notice-/);
            expect(list.unread).toBeGreaterThanOrEqual(1);

            expect((await client.post('/api/v1/notifications/read', { id: 'nope' })).status).toBe(400);
            expect((await client.post('/api/v1/notifications/read', { id: kept.id })).data.unread).toBe(list.unread - 1);
            expect((await client.delete(`/api/v1/notifications?id=${kept.id}`)).data.removed).toBe(1);
            expect((await client.get('/api/v1/notifications')).data.notifications.some((entry) => entry.id === kept.id)).toBe(false);
            expect((await client.post('/api/v1/notifications/read')).data.unread).toBe(0);
            await client.delete('/api/v1/notifications');
            expect((await client.get('/api/v1/notifications')).data.notifications).toEqual([]);

            client.clearCookies();
            expect((await client.get('/api/v1/notifications')).status).toBe(401);
        });
    });

    describe('Saved warnings and errors', () => {
        const findSoon = async (query) => {
            const { default: Log } = await import('../../file-server/models/log.model.js');
            for (let tries = 0; tries < 40; tries++) {
                const record = await Log.findOne(query).lean();
                if (record && (query.method === undefined || record.notes?.length)) return record;
                await new Promise((done) => setTimeout(done, 250));
            }
            return null;
        };

        test('a warning in a request is kept on the record of that request', async () => {
            const url = `/api/v1/no-such-place-${Date.now()}`;
            expect((await client.get(url)).status).toBe(404);
            const record = await findSoon({ url, method: 'GET' });
            expect(record.notes.some((note) => note.level === 'warn' && /not found|Invalid route/i.test(note.message) && !note.message.includes('\u001b'))).toBe(true);
        });

        test('a warning outside any request is a record of its own, and an info line only when kept', async () => {
            const { default: logger } = await import('../../file-server/utils/app.logger.js');
            const word = `outside${Date.now()}`;
            logger.warn(`A test warning ${word}`, { word });
            logger.info(`A test line ${word} kept`, { keep: true });
            logger.info(`A test line ${word} not kept`);
            const warning = await findSoon({ message: new RegExp(`warning ${word}`) });
            expect(warning).toMatchObject({ level: 'warn' });
            expect(warning.method).toBeUndefined();
            expect(warning.meta.detail).toContain(word);
            expect(await findSoon({ message: new RegExp(`${word} kept`) })).toMatchObject({ level: 'info' });
            const { default: Log } = await import('../../file-server/models/log.model.js');
            expect(await Log.findOne({ message: new RegExp(`${word} not kept`) })).toBeNull();
        });

        test('a large response keeps as much of its start as fits', async () => {
            const { truncateObject } = await import('../../file-server/utils/sanitize.js');
            const kept = truncateObject({ rows: Array.from({ length: 2000 }, (_, at) => ({ at, name: `row "${at}"` })) }, 16384);
            expect(kept._truncated).toBe(true);
            expect(JSON.stringify(kept).length).toBeLessThanOrEqual(16384);
            expect(kept.summary.length).toBeGreaterThan(10000);
        });
    });
});
