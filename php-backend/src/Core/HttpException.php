<?php

declare(strict_types=1);

namespace Portal\Core;

use RuntimeException;

class HttpException extends RuntimeException
{
    public readonly int $statusCode;
    public readonly array $errors;

    public function __construct(int $statusCode, string $message, array $errors = [])
    {
        parent::__construct($message, $statusCode);
        $this->statusCode = $statusCode;
        $this->errors = $errors;
    }
}
