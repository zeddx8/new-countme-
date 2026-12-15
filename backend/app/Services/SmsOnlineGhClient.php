<?php

namespace App\Services;

use App\Exceptions\SmsDeliveryException;
use App\Support\PhoneNumber;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class SmsOnlineGhClient
{
    public function isConfigured(): bool
    {
        return (string) config('services.sms_online_gh.api_key') !== ''
            && (string) config('services.sms_online_gh.sender') !== '';
    }

    public function send(string $phone, string $message): void
    {
        $apiKey = (string) config('services.sms_online_gh.api_key');
        $sender = (string) config('services.sms_online_gh.sender');
        if ($apiKey === '' || $sender === '') {
            throw new SmsDeliveryException('SMSOnlineGH API key and approved sender name must be configured.');
        }

        $destination = PhoneNumber::normalize($phone);
        if (!$destination || strlen($destination) < 9 || strlen($destination) > 15) {
            throw new SmsDeliveryException('The guardian phone number is not a valid SMS destination.');
        }

        try {
            $response = Http::acceptJson()
                ->withHeaders(['Authorization' => 'key ' . $apiKey])
                ->timeout(15)
                ->post((string) config('services.sms_online_gh.endpoint'), [
                    'text' => $message,
                    'type' => 0,
                    'sender' => $sender,
                    'destinations' => [$destination],
                ]);
        } catch (ConnectionException $exception) {
            Log::error('SMSOnlineGH connection failed.', ['message' => $exception->getMessage()]);
            throw new SmsDeliveryException('The SMS provider could not be reached.', previous: $exception);
        }

        $handshake = $response->json('handshake');
        if (
            !$response->successful()
            || !is_array($handshake)
            || ($handshake['id'] ?? null) !== 0
            || ($handshake['label'] ?? null) !== 'HSHK_OK'
        ) {
            Log::error('SMSOnlineGH rejected a message.', [
                'http_status' => $response->status(),
                'handshake' => is_array($handshake) ? $handshake : null,
            ]);
            throw new SmsDeliveryException('SMSOnlineGH did not accept the message.');
        }
    }
}
