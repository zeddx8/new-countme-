<?php

namespace App\Services;

use App\Exceptions\FaceMatcherUnavailableException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class FaceMatcherClient
{
    public function validateFace(string $image, string $mimeType): array
    {
        return $this->request('/validate', ['face_image' => [$image, 'face-upload', $mimeType]]);
    }

    public function inspectEnrollmentFrame(
        string $image,
        string $mimeType,
        string $expectedPose,
        ?float $centerYaw,
    ): array
    {
        $data = ['expected_pose' => $expectedPose];
        if ($centerYaw !== null) {
            $data['center_yaw'] = $centerYaw;
        }

        return $this->request('/inspect-frame', [
            'face_image' => [$image, 'enrollment-scan', $mimeType],
        ], $data);
    }

    public function validateLiveness(array $images, array $sequence): array
    {
        if (count($images) !== 3 || !in_array($sequence, [['left', 'right'], ['right', 'left']], true)) {
            throw new \InvalidArgumentException('A valid three-frame liveness sequence is required.');
        }

        return $this->request('/validate-liveness', [
            'center_image' => [$images[0], 'center-capture', 'image/jpeg'],
            'first_turn_image' => [$images[1], 'first-turn-capture', 'image/jpeg'],
            'second_turn_image' => [$images[2], 'second-turn-capture', 'image/jpeg'],
        ], [
            'first_turn' => $sequence[0],
            'second_turn' => $sequence[1],
        ]);
    }

    public function compareFaces(string $reference, string $probe, string $probeMimeType): array
    {
        return $this->request('/match', [
            'reference_image' => [$reference, 'registered-face', 'image/jpeg'],
            'probe_image' => [$probe, 'live-capture', $probeMimeType],
        ]);
    }

    public function matchWithLiveness(string $reference, array $images, array $sequence): array
    {
        if (count($images) !== 3 || count($sequence) !== 2 || !in_array($sequence, [['left', 'right'], ['right', 'left']], true)) {
            throw new \InvalidArgumentException('A valid three-frame liveness sequence is required.');
        }

        return $this->request('/match-liveness', [
            'reference_image' => [$reference, 'registered-face', 'image/jpeg'],
            'center_image' => [$images[0], 'center-capture', 'image/jpeg'],
            'first_turn_image' => [$images[1], 'first-turn-capture', 'image/jpeg'],
            'second_turn_image' => [$images[2], 'second-turn-capture', 'image/jpeg'],
        ], [
            'first_turn' => $sequence[0],
            'second_turn' => $sequence[1],
        ]);
    }

    private function request(string $path, array $files, array $data = []): array
    {
        $url = rtrim((string) config('services.face_matcher.url'), '/');
        $token = (string) config('services.face_matcher.token');
        if ($url === '' || $token === '') {
            throw new FaceMatcherUnavailableException('The self-hosted face matcher is not configured.');
        }

        $http = Http::withToken($token)->timeout(45);
        foreach ($files as $field => [$contents, $filename, $mimeType]) {
            $http = $http->attach($field, $contents, $filename, ['Content-Type' => $mimeType]);
        }

        try {
            $response = $http->post($url . $path, $data);
        } catch (ConnectionException $exception) {
            Log::error('Face matcher connection failed.', ['message' => $exception->getMessage()]);
            throw new FaceMatcherUnavailableException('The face verification service is unavailable.');
        }

        if (!$response->successful() || !is_array($response->json())) {
            Log::error('Face matcher returned an invalid response.', ['status' => $response->status()]);
            throw new FaceMatcherUnavailableException('The face verification service could not process the request.');
        }

        return $response->json();
    }
}
