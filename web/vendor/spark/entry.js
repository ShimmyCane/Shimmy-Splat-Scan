// Bundle entry for the Make 3D Scan viewer. Built once in the sandbox into
// web/vendor/spark/spark-bundle.js (classic script, so it runs from file://).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';

window.MSVendor = { THREE, OrbitControls, PointerLockControls, SparkRenderer, SplatMesh };
