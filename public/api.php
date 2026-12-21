<?php
/**
 * Akbar Media Group - Universal Hosting CMS API Backend
 * Menyimpan seluruh data CMS secara terpusat di server hosting (db.json)
 * Cocok untuk Shared Hosting (cPanel, Hostinger, Niagahoster) tanpa Node.js
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Cache-Control, Pragma');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Cache-Control: post-check=0, pre-check=0', false);
header('Pragma: no-cache');
header('Expires: 0');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$dbFile = __DIR__ . '/db.json';

function readDb($dbFile) {
    if (file_exists($dbFile)) {
        $content = @file_get_contents($dbFile);
        if ($content !== false && strlen(trim($content)) > 0) {
            $decoded = json_decode($content, true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
    }
    return [
        'siteConfig' => null,
        'promotions' => null,
        'packages' => null,
        'services' => null,
        'testimonials' => null,
        'coverageAreas' => null,
        'leads' => null,
        'updatedAt' => null
    ];
}

function writeDb($dbFile, &$data) {
    $data['updatedAt'] = gmdate('Y-m-d\TH:i:s.v\Z');
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return ['ok' => false, 'error' => 'Gagal mengenkode data JSON'];
    }

    $tmpFile = $dbFile . '.' . getmypid() . '.' . mt_rand(1000, 9999) . '.tmp';
    $written = @file_put_contents($tmpFile, $json, LOCK_EX);
    if ($written !== false && @rename($tmpFile, $dbFile)) {
        return ['ok' => true];
    }
    if (file_exists($tmpFile)) {
        @unlink($tmpFile);
    }

    // Fallback direct write
    $fallback = @file_put_contents($dbFile, $json, LOCK_EX);
    if ($fallback !== false) {
        return ['ok' => true];
    }

    return [
        'ok' => false,
        'error' => 'Gagal menulis file db.json di hosting. Periksa izin folder (chmod 755/775).'
    ];
}

function respondWriteResult($result, $payload) {
    if (!$result['ok']) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => $result['error']]);
        return;
    }
    echo json_encode(array_merge(['success' => true], $payload));
}

$action = isset($_GET['action']) ? $_GET['action'] : 'data';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if ($action === 'status') {
        $probeFile = $dbFile . '.probe';
        $writable = @file_put_contents($probeFile, 'ok') !== false;
        if (file_exists($probeFile)) {
            @unlink($probeFile);
        }
        echo json_encode([
            'status' => 'online',
            'engine' => 'php_hosting',
            'dbPath' => $dbFile,
            'writable' => $writable,
            'serverTime' => gmdate('Y-m-d\TH:i:s.v\Z')
        ]);
        exit;
    }

    $data = readDb($dbFile);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $rawInput = file_get_contents('php://input');
    $payload = null;
    if ($rawInput !== false && strlen(trim($rawInput)) > 0) {
        $payload = json_decode($rawInput, true);
        if (json_last_error() !== JSON_ERROR_NONE) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Payload JSON tidak valid']);
            exit;
        }
    }

    $data = readDb($dbFile);

    switch ($action) {
        case 'site-config':
            $data['siteConfig'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['siteConfig' => $data['siteConfig'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'promotions':
            $data['promotions'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['promotions' => $data['promotions'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'packages':
            $data['packages'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['packages' => $data['packages'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'services':
            $data['services'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['services' => $data['services'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'testimonials':
            $data['testimonials'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['testimonials' => $data['testimonials'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'coverage':
            $data['coverageAreas'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['coverageAreas' => $data['coverageAreas'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'leads':
            $data['leads'] = $payload;
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['leads' => $data['leads'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'leads-add':
            $newLead = is_array($payload) ? $payload : [];
            $newLead['id'] = 'lead-' . round(microtime(true) * 1000);
            $newLead['status'] = 'Baru';
            $newLead['createdAt'] = date('d/m/y, H.i');
            if (!isset($data['leads']) || !is_array($data['leads'])) {
                $data['leads'] = [];
            }
            array_unshift($data['leads'], $newLead);
            $result = writeDb($dbFile, $data);
            respondWriteResult($result, ['newLead' => $newLead, 'leads' => $data['leads'], 'updatedAt' => $data['updatedAt']]);
            break;

        case 'import':
            if (is_array($payload)) {
                if (array_key_exists('siteConfig', $payload) && $payload['siteConfig'] !== null) {
                    $data['siteConfig'] = $payload['siteConfig'];
                }
                if (array_key_exists('promotions', $payload) && is_array($payload['promotions'])) {
                    $data['promotions'] = $payload['promotions'];
                }
                if (array_key_exists('packages', $payload) && is_array($payload['packages'])) {
                    $data['packages'] = $payload['packages'];
                }
                if (array_key_exists('services', $payload) && is_array($payload['services'])) {
                    $data['services'] = $payload['services'];
                }
                if (array_key_exists('testimonials', $payload) && is_array($payload['testimonials'])) {
                    $data['testimonials'] = $payload['testimonials'];
                }
                if (array_key_exists('coverageAreas', $payload) && is_array($payload['coverageAreas'])) {
                    $data['coverageAreas'] = $payload['coverageAreas'];
                } elseif (array_key_exists('coverage', $payload) && is_array($payload['coverage'])) {
                    $data['coverageAreas'] = $payload['coverage'];
                }
                if (array_key_exists('leads', $payload) && is_array($payload['leads'])) {
                    $data['leads'] = $payload['leads'];
                }
                $result = writeDb($dbFile, $data);
                respondWriteResult($result, ['data' => $data, 'updatedAt' => $data['updatedAt']]);
            } else {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Format data import tidak valid']);
            }
            break;

        case 'reset':
            if (file_exists($dbFile) && !@unlink($dbFile)) {
                http_response_code(500);
                echo json_encode(['success' => false, 'error' => 'Gagal menghapus file db.json di hosting']);
                break;
            }
            echo json_encode(['success' => true, 'updatedAt' => gmdate('Y-m-d\TH:i:s.v\Z')]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Invalid action']);
            break;
    }
    exit;
}
