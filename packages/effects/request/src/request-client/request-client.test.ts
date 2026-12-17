import type { AxiosResponse } from 'axios';

import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateResponseInterceptor,
  defaultResponseInterceptor,
} from './preset-interceptors';

import { RequestClient } from './request-client';

describe('requestClient', () => {
  let mock: MockAdapter;
  let requestClient: RequestClient;

  beforeEach(() => {
    mock = new MockAdapter(axios);
    requestClient = new RequestClient();
  });

  afterEach(() => {
    mock.reset();
  });

  it('should successfully make a GET request', async () => {
    mock.onGet('test/url').reply(200, { data: 'response' });

    const response = await requestClient.get('test/url');

    expect(response.data).toEqual({ data: 'response' });
  });

  it('should successfully make a POST request', async () => {
    const postData = { key: 'value' };
    const mockData = { data: 'response' };
    mock.onPost('/test/post', postData).reply(200, mockData);
    const response = await requestClient.post('/test/post', postData);
    expect(response.data).toEqual(mockData);
  });

  it('should successfully make a PUT request', async () => {
    const putData = { key: 'updatedValue' };
    const mockData = { data: 'updated response' };
    mock.onPut('/test/put', putData).reply(200, mockData);
    const response = await requestClient.put('/test/put', putData);
    expect(response.data).toEqual(mockData);
  });

  it('should successfully make a DELETE request', async () => {
    const mockData = { data: 'delete response' };
    mock.onDelete('/test/delete').reply(200, mockData);
    const response = await requestClient.delete('/test/delete');
    expect(response.data).toEqual(mockData);
  });

  it('should handle network errors', async () => {
    mock.onGet('/test/error').networkError();
    try {
      await requestClient.get('/test/error');
      expect(true).toBe(false);
    } catch (error: any) {
      expect(error.isAxiosError).toBe(true);
      expect(error.message).toBe('Network Error');
    }
  });

  it('should handle timeout', async () => {
    mock.onGet('/test/timeout').timeout();
    try {
      await requestClient.get('/test/timeout');
      expect(true).toBe(false);
    } catch (error: any) {
      expect(error.isAxiosError).toBe(true);
      expect(error.code).toBe('ECONNABORTED');
    }
  });

  it('should successfully upload a file', async () => {
    const fileData = new Blob(['file contents'], { type: 'text/plain' });

    mock.onPost('/test/upload').reply((config) => {
      return config.data instanceof FormData && config.data.has('file')
        ? [200, { data: 'file uploaded' }]
        : [400, { error: 'Bad Request' }];
    });

    const response = await requestClient.upload('/test/upload', {
      file: fileData,
    });
    expect(response.data).toEqual({ data: 'file uploaded' });
  });

  it('should successfully download a file as a blob', async () => {
    const mockFileContent = new Blob(['mock file content'], {
      type: 'text/plain',
    });

    mock.onGet('/test/download').reply(200, mockFileContent);

    const res =
      await requestClient.download<AxiosResponse<Blob>>('/test/download');

    expect(res.data).toBeInstanceOf(Blob);
  });
});

describe('requestClient per-request error preservation', () => {
  let client: RequestClient;
  let mock: MockAdapter;
  let interceptedError: unknown;

  beforeEach(() => {
    client = new RequestClient();
    mock = new MockAdapter(client.instance);
    interceptedError = undefined;
    client.addResponseInterceptor({
      rejected: (error: unknown) => {
        interceptedError = error;
        throw error;
      },
    });
  });

  afterEach(() => {
    mock.restore();
  });

  const httpFailures = [
    { name: '502 JSON', status: 502, body: { message: 'upstream failed' } },
    { name: '502 HTML', status: 502, body: '<html>Bad Gateway</html>' },
    { name: '400 JSON', status: 400, body: { message: 'invalid input' } },
  ];

  for (const failure of httpFailures) {
    it(`preserves the original Axios error for ${failure.name}`, async () => {
      mock.onGet('/failure').reply(failure.status, failure.body);

      const rejection = await client
        .get('/failure', { preserveError: true })
        .catch((error: unknown) => error);

      expect(rejection).toBe(interceptedError);
      expect(axios.isAxiosError(rejection)).toBe(true);
      if (!axios.isAxiosError(rejection))
        throw new Error('Expected Axios error');
      expect(rejection.response?.status).toBe(failure.status);
      expect(rejection.response?.data).toEqual(failure.body);
      expect(mock.history.get).toHaveLength(1);
    });

    it.each([undefined, false])(
      `keeps legacy response-body rejection for ${failure.name} with flag %s`,
      async (preserveError) => {
        mock.onGet('/failure').reply(failure.status, failure.body);

        const rejection = await client
          .get('/failure', { preserveError })
          .catch((error: unknown) => error);

        expect(rejection).toEqual(failure.body);
        expect(axios.isAxiosError(rejection)).toBe(false);
        expect(mock.history.get).toHaveLength(1);
      },
    );
  }

  it.each([true, false, undefined])(
    'keeps real business interceptor rejection with flag %s',
    async (preserveError) => {
      const body = { code: 400, data: null, message: 'business rejected' };
      client.addResponseInterceptor(
        defaultResponseInterceptor({
          codeField: 'code',
          dataField: 'data',
          successCode: 0,
        }),
      );
      let businessError: unknown;
      client.addResponseInterceptor({
        rejected: (error: unknown) => {
          businessError = error;
          throw error;
        },
      });
      mock.onGet('/business').reply(200, body);

      const rejection = await client
        .get('/business', { preserveError, responseReturn: 'data' })
        .catch((error: unknown) => error);

      if (preserveError) {
        expect(rejection).toBe(businessError);
        expect(rejection).toMatchObject({
          status: 200,
          response: { status: 200, data: body },
        });
      } else {
        expect(rejection).toEqual(body);
      }
      expect(mock.history.get).toHaveLength(1);
    },
  );

  it.each([true, false, undefined])(
    'does not change successful unwrap with flag %s',
    async (preserveError) => {
      client.addResponseInterceptor(
        defaultResponseInterceptor({
          codeField: 'code',
          dataField: 'data',
          successCode: 0,
        }),
      );
      mock.onGet('/success').reply(200, { code: 0, data: { saved: true } });

      await expect(
        client.get('/success', { preserveError, responseReturn: 'data' }),
      ).resolves.toEqual({ saved: true });
      expect(mock.history.get).toHaveLength(1);
    },
  );

  it.each([true, false, undefined])(
    'preserves network error identity with flag %s',
    async (preserveError) => {
      mock.onGet('/network').networkError();
      const rejection = await client
        .get('/network', { preserveError })
        .catch((error: unknown) => error);
      expect(rejection).toBe(interceptedError);
      expect(axios.isAxiosError(rejection)).toBe(true);
      expect(rejection).toMatchObject({ message: 'Network Error' });
      expect(mock.history.get).toHaveLength(1);
    },
  );

  for (const failure of [
    new Error('unexpected failure'),
    new TypeError('unexpected type'),
  ]) {
    it.each([true, false, undefined])(
      `preserves unknown ${failure.name} identity with flag %s`,
      async (preserveError) => {
        client.addRequestInterceptor({
          fulfilled: () => {
            throw failure;
          },
        });
        const rejection = await client
          .get('/unknown', { preserveError })
          .catch((error: unknown) => error);
        expect(rejection).toBe(failure);
        expect(mock.history.get).toHaveLength(0);
      },
    );
  }

  it('does not retain the flag on later requests or defaults', async () => {
    const body = { message: 'failed' };
    mock.onGet('/failure').reply(502, body);
    const first = await client
      .get('/failure', { preserveError: true })
      .catch((error: unknown) => error);
    expect(axios.isAxiosError(first)).toBe(true);
    await expect(client.get('/failure')).rejects.toEqual(body);
    expect(mock.history.get).toHaveLength(2);
    expect(client.instance.defaults).not.toHaveProperty('preserveError');
    expect(mock.history.get[1]).not.toHaveProperty('preserveError');
  });

  it('requires the boolean true rather than a truthy value', async () => {
    const config = { preserveError: false };
    Reflect.set(config, 'preserveError', 'true');
    mock.onGet('/failure').reply(502, 'legacy body');
    await expect(client.get('/failure', config)).rejects.toBe('legacy body');
    expect(mock.history.get).toHaveLength(1);
  });

  it.each([200, 401, 502])(
    'keeps the flag through a real 401 retry ending in %s',
    async (status) => {
      const doRefreshToken = vi.fn(async () => 'isolated-test-token');
      const doReAuthenticate = vi.fn(async () => {});
      client.addResponseInterceptor(
        defaultResponseInterceptor({
          codeField: 'code',
          dataField: 'data',
          successCode: 0,
        }),
      );
      client.addResponseInterceptor(
        authenticateResponseInterceptor({
          client,
          doRefreshToken,
          doReAuthenticate,
          enableRefreshToken: true,
          formatToken: (token) => `Bearer ${token}`,
        }),
      );
      mock.onGet('/retry').replyOnce(401, { message: 'expired' });
      mock
        .onGet('/retry')
        .replyOnce(status, { code: 0, data: { saved: true } });

      const result = await client
        .get('/retry', { preserveError: true, responseReturn: 'data' })
        .catch((error: unknown) => error);

      if (status === 200) {
        expect(result).toEqual({ saved: true });
      } else {
        expect(result).toBe(interceptedError);
        expect(axios.isAxiosError(result)).toBe(true);
        if (!axios.isAxiosError(result))
          throw new Error('Expected Axios error');
        expect(result.response?.status).toBe(status);
      }
      expect(mock.history.get).toHaveLength(2);
      expect(
        mock.history.get.map((config) => Reflect.get(config, 'preserveError')),
      ).toEqual([true, true]);
      expect(doRefreshToken).toHaveBeenCalledTimes(1);
      expect(doReAuthenticate).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(client.isRefreshing).toBe(false);
      expect(client.refreshTokenQueue).toEqual([]);
    },
  );

  it('preserves a 401 without adding requests when refresh is disabled', async () => {
    const doRefreshToken = vi.fn(async () => 'isolated-test-token');
    const doReAuthenticate = vi.fn(async () => {});
    client.addResponseInterceptor(
      authenticateResponseInterceptor({
        client,
        doRefreshToken,
        doReAuthenticate,
        enableRefreshToken: false,
        formatToken: () => null,
      }),
    );
    mock.onGet('/expired').reply(401, { message: 'expired' });
    const rejection = await client
      .get('/expired', { preserveError: true })
      .catch((error: unknown) => error);
    expect(rejection).toBe(interceptedError);
    expect(axios.isAxiosError(rejection)).toBe(true);
    expect(mock.history.get).toHaveLength(1);
    expect(doRefreshToken).not.toHaveBeenCalled();
    expect(doReAuthenticate).toHaveBeenCalledTimes(1);
  });
});
