/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or (at your option)
 * any later version.
 */

/**
 * Base class for jsflp exceptions.
 *
 * It is not guaranteed that exceptions raised from jsflp always subclass Error.
 * This is done to prevent duplication of exceptions. All exceptions raised by
 * a function (in its body) explicitly are documented.
 */
export class FLPError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = "FLPError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class EventIDOutOfRange extends FLPError {
  constructor(id: number, expected: readonly number[]) {
    super(`Expected ID in ${JSON.stringify(expected)}; got ${id} instead`);
    this.name = "EventIDOutOfRange";
  }
}

export class InvalidEventChunkSize extends FLPError {
  constructor(expected: number, got: number) {
    super(`Expected a bytes object of length ${expected}; got ${got}`);
    this.name = "InvalidEventChunkSize";
  }
}

export class PropertyCannotBeSet extends FLPError {
  constructor(...ids: (number | string)[]) {
    super(`Event(s) ${JSON.stringify(ids)} was / were not found`);
    this.name = "PropertyCannotBeSet";
  }
}

/** Base class for parsing exceptions. */
export class DataCorrupted extends FLPError {
  constructor(message?: string) {
    super(message);
    this.name = "DataCorrupted";
  }
}

/** Header chunk contains an unexpected / invalid value. */
export class HeaderCorrupted extends DataCorrupted {
  constructor(desc: string) {
    super(`Error parsing header: ${desc}`);
    this.name = "HeaderCorrupted";
  }
}

/** Model's iterator fails to generate any model. */
export class NoModelsFound extends DataCorrupted {
  constructor(message?: string) {
    super(message);
    this.name = "NoModelsFound";
  }
}

/** An invalid index is passed to model's accessor. */
export class ModelNotFound extends DataCorrupted {
  constructor(key: number | string) {
    super(`Model not found for key: ${String(key)}`);
    this.name = "ModelNotFound";
  }
}

/** String decoder couldn't be decided due to absence of project version. */
export class VersionNotDetected extends DataCorrupted {
  constructor() {
    super("Could not determine string encoding because version was not detected");
    this.name = "VersionNotDetected";
  }
}

/** A channel could not be found by IID or name. */
export class ChannelNotFound extends ModelNotFound {
  constructor(key: number | string) {
    super(key);
    this.name = "ChannelNotFound";
  }
}
